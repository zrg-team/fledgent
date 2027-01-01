import {
  appOf,
  builtins,
  clients,
  each,
  partKey,
  presets,
  type AppUse,
  type Machine,
  type PartState,
  type Request,
  type View,
} from '@fledgent/contracts'
import { isInstalled } from './get'
import { simulateKit } from './kit'

type Order = Extract<Request, { op: 'useApp' }>
type Drop = Extract<Request, { op: 'dropApp' }>

/** The client that most projects use. Between equal ones, the first project decides. */
export function suggested(agents: View[]) {
  const uses = (a: View) => agents.filter((x) => x.client === a.client).length
  return agents.toSorted((x, y) => uses(y) - uses(x))[0]?.client ?? clients[0]
}
/** A computer that has everything except Blender, to show both states. */
export const sampleMachine = (agents: View[]): Machine => ({
  platform: navigator.userAgent.includes('Windows')
    ? 'windows'
    : navigator.userAgent.includes('Mac')
      ? 'mac'
      : 'linux',
  places: [
    { path: '~/Projects', projects: 2 },
    { path: '~/Work', projects: 1 },
    { path: '~/Documents', projects: 0 },
    { path: '~/Desktop', projects: 0 },
  ],
  clients: each(isInstalled),
  client: [suggested(agents), ...clients].find(isInstalled),
  runners: ['npx', 'uvx'],
  programs: {
    node: { path: '/usr/bin/node', version: '24.12.0', listed: true },
    python: { path: '/usr/bin/python3', version: '3.13.1', listed: true },
    uv: { path: '/usr/bin/uv', version: '0.14.0', listed: true },
    git: { path: '/usr/bin/git', version: '2.52.0', listed: true },
    browser: { path: '/usr/bin/google-chrome', listed: true },
  },
})

const partsOf = (r: Order) => {
  const app = appOf(r.app)
  return [
    ...(app?.skills ?? [])
      .filter((s) => !r.skills || r.skills.some((x) => x.id === s.id))
      .map((s) => partKey('skill', s.id)),
    ...(app?.tools ?? [])
      .filter((id) => !r.tools || r.tools.includes(id))
      .map((id) => partKey('tool', id)),
    partKey('profile', r.client),
  ]
}
/** How far a made-up setup is: `part` goes from 0 to 1, and two parts arrive at a time. */
export function sampleParts(r: Order, part: number) {
  const keys = partsOf(r)
  const ready = Math.floor(keys.length * part)
  const parts: Record<string, PartState> = Object.fromEntries(
    keys.slice(0, ready + 2).map((key, i) => [key, i < ready ? 'done' : 'doing']),
  )
  return { parts, step: ready, steps: keys.length }
}

/** Sets up an app on sample data. Nothing is downloaded. */
export function simulateApp(a: View, r: Order) {
  const app = appOf(r.app)
  if (!app) return
  const before = a.policy.apps?.find((u) => u.id === app.id)
  const keys = partsOf(r)
  const skills: AppUse['skills'] = app.skills
    .filter((s) => keys.includes(partKey('skill', s.id)))
    .map((s) => {
      const name = s.id.split('/').at(-1)!
      const there = a.kit?.skills.some((x) => x.name === name)
      if (!there)
        simulateKit(a, {
          op: 'installSkill',
          id: a.id,
          version: a.version,
          from: s,
          clients: [...clients],
          scope: 'repo',
          risk: false,
        })
      return { id: s.id, name, own: before?.skills.find((x) => x.id === s.id)?.own ?? !there }
    })
  const routes = (a.freehand!.routes ??= [])
  const tools: AppUse['tools'] = app.tools
    .filter((id) => keys.includes(partKey('tool', id)))
    .map((id) => {
      const tool = builtins.find((b) => b.name === id)?.tool,
        preset = presets.find((p) => p.id === id)
      let route = routes.find((x) => (tool ? x.tool === tool : x.preset === id))
      if (!route && preset) {
        const key = [...id].map((c) => c.charCodeAt(0).toString(16)).join('')
        route = {
          key: key.padEnd(32, '0').slice(0, 32),
          name: id,
          description: preset.title,
          preset: preset.id,
          transport: 'command' in preset ? 'stdio' : 'http',
          origin: 'local',
          scope: 'user',
          enabled: false,
        }
        routes.push(route)
      }
      const own = before?.tools.find((x) => x.id === id)?.own ?? !route?.enabled
      if (route) route.enabled = true
      return { id, name: route?.name ?? id, own }
    })
  const use: AppUse = {
    id: app.id,
    at: before?.at ?? Date.now(),
    brief: r.brief ?? before?.brief ?? app.brief,
    skills,
    tools,
    missed: [],
  }
  a.policy.apps = before
    ? a.policy.apps!.map((u) => (u.id === app.id ? use : u))
    : [use, ...(a.policy.apps ?? [])]
  a.profiles[r.client].state = 'ready'
}

export function simulateDrop(a: View, r: Drop) {
  const use = a.policy.apps?.find((u) => u.id === r.app)
  if (!use) return
  const left = a.policy.apps!.filter((u) => u !== use)
  a.policy.apps = left
  if (r.tools)
    for (const { id, name, own } of use.tools) {
      const route = a.freehand?.routes?.find((x) => x.name === name)
      if (route && own && !left.some((u) => u.tools.some((x) => x.id === id))) route.enabled = false
    }
  if (r.skills && a.kit)
    a.kit.skills = a.kit.skills.filter((s) => !use.skills.some((x) => x.own && x.name === s.name))
}
