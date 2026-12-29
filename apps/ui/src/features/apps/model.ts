import {
  appOf,
  builtins,
  presets,
  type App,
  type AppUse,
  type InstalledSkill,
  type Machine,
  type MarketPick,
  type PartKind,
  type Request,
  type Route,
  type Snapshot,
  type View,
} from '@fledgent/contracts'
import type { Text, Translator } from '@fledgent/i18n'
import { Wrench } from 'lucide-react'
import { kitOf } from '../../lib/kit'
import { toolIcon } from '../../lib/servers'

export const appName = (id: string, t: Translator) => t.maybe(`appText.${id}_name`) ?? id
/** The same rule of thumb that the Skills page uses for its numbers. */
export const tokensOf = (text: string) => Math.ceil(text.length / 4)
export const usersOf = (agents: View[], id: string) =>
  agents.filter((a) => a.policy.apps?.some((u) => u.id === id))
/** Apps that work in a project already come first. The rest keeps its order. */
export const ownFirst = (apps: App[], agents: View[]) => [
  ...apps.filter((x) => usersOf(agents, x.id).length),
  ...apps.filter((x) => !usersOf(agents, x.id).length),
]
/** Programs without which the app makes nothing. Unknown until this computer has been looked at. */
export const lacking = (app: App, machine?: Machine) =>
  machine ? app.programs.filter((p) => p.need === 'must' && !machine.programs[p.id]) : []

export const skillTitle = (id: string) => id.split('/').at(-1)!
/** The name and the icon of a tool, and who makes it. */
export function toolOf(id: string, t: Translator) {
  const own = builtins.find((b) => b.name === id)
  if (own)
    return {
      icon: toolIcon({ tool: own.tool }) ?? Wrench,
      title: t(`toolName.${own.tool}` as 'toolName.git_refs'),
      about: t(`toolAbout.${own.tool}` as 'toolAbout.git_refs'),
    }
  const preset = presets.find((p) => p.id === id)
  return preset
    ? {
        icon: toolIcon({ preset: id }) ?? Wrench,
        title: preset.title,
        about: t(`presetAbout.${preset.id}`),
        by: preset.by,
        site: preset.site,
        /** The program that has to be here to start it. */
        runner: 'command' in preset ? preset.command : undefined,
      }
    : { icon: Wrench, title: id, about: '' }
}

const copyOf = (skills: InstalledSkill[], pick: MarketPick) =>
  skills.find((s) => s.origin?.id === pick.id) ?? skills.find((s) => s.name === skillTitle(pick.id))
function routeOf(routes: Route[], id: string) {
  const tool = builtins.find((b) => b.name === id)?.tool
  return routes.find(
    (r) => r.enabled && (tool ? r.origin === 'builtin' && r.tool === tool : r.preset === id),
  )
}
/** Parts of the app that a project has already, before the app is set up. */
export function already(a: View, app: App) {
  const skills = kitOf(a).skills.filter((s) => s.scope !== 'learned')
  return {
    skills: app.skills.filter((s) => copyOf(skills, s)).map((s) => s.id),
    tools: app.tools.filter((id) => routeOf(a.freehand?.routes ?? [], id)),
  }
}

export type PartRow = {
  kind: PartKind
  id: string
  /** `gone`: it was there, and something outside the app took it away. `out`: not chosen. */
  state: 'ok' | 'missed' | 'off' | 'gone' | 'out'
  why?: Text
}
/** Whether everything that belongs to a used app is still in place. */
export function standing(a: View, use: AppUse, app = appOf(use.id)): PartRow[] {
  const kit = a.kit?.skills,
    routes = a.freehand?.routes
  const missed = use.missed.map((m): PartRow => ({ ...m, state: 'missed' }))
  const isMissed = (kind: PartKind, id: string) => missed.some((m) => m.kind === kind && m.id === id)
  const skills = use.skills.map((s): PartRow => {
    const there = !kit || kit.some((x) => x.scope !== 'learned' && x.name === s.name)
    return { kind: 'skill', id: s.id, state: there ? 'ok' : 'gone' }
  })
  const tools = use.tools.map((s): PartRow => {
    const route = routes?.find((r) => r.name === s.name)
    return {
      kind: 'tool',
      id: s.id,
      state: !routes || route?.enabled ? 'ok' : route ? 'off' : 'gone',
    }
  })
  const out = (kind: 'skill' | 'tool', ids: string[], known: PartRow[]) =>
    ids
      .filter((id) => !known.some((r) => r.id === id) && !isMissed(kind, id))
      .map((id): PartRow => ({ kind, id, state: 'out' }))
  const rows = [
    ...skills,
    ...out('skill', app?.skills.map((s) => s.id) ?? [], skills),
    ...tools,
    ...out('tool', app?.tools ?? [], tools),
  ]
  // A profile that is missing for one client can be there for the one that is used.
  const profile = a.profiles[a.client].state
  const profileRow: PartRow | undefined = missed.find((m) => m.kind === 'profile') ?? {
    kind: 'profile',
    id: a.client,
    state: profile === 'ready' ? 'ok' : profile === 'absent' ? 'gone' : 'off',
  }
  return [...missed.filter((m) => m.kind !== 'profile'), ...rows, profileRow]
}
export const isProblem = (r: PartRow) => r.state !== 'ok' && r.state !== 'out'

/** The request that sets up what is missing again, and leaves the rest as it is. */
export function repair(a: View, use: AppUse): Extract<Request, { op: 'useApp' }> {
  const app = appOf(use.id)
  const wanted = (kind: 'skill' | 'tool') =>
    standing(a, use)
      .filter((r) => r.kind === kind && r.state !== 'out')
      .map((r) => r.id)
  return {
    op: 'useApp',
    id: a.id,
    version: a.version,
    app: use.id,
    client: a.client,
    skills: app?.skills.filter((s) => wanted('skill').includes(s.id)),
    tools: wanted('tool'),
  }
}

/** What the message says when an app has been set up. */
export function setUpMessage(r: Extract<Request, { op: 'useApp' }>, { agents }: Snapshot) {
  const use = agents.find((a) => a.id === r.id)?.policy.apps?.find((u) => u.id === r.app)
  const count = use?.missed.length ?? 0
  return (t: Translator) => {
    const app = appName(r.app, t)
    return count ? t('apps.noticePartly', { app, count }) : t('apps.noticeReady', { app })
  }
}

/** A name that no project has yet. The folder gets the same one. */
export function freeName(id: string, agents: View[]) {
  const taken = new Set(agents.map((a) => a.name))
  for (let n = 1; ; n++) {
    const name = n === 1 ? 'my-' + id : `my-${id}-${n}`
    if (!taken.has(name)) return name.slice(0, 48)
  }
}
/** The short name of each folder. Folders with the same name get the one above them as well. */
export function placeNames(paths: string[]) {
  const parts = paths.map((p) => p.split(/[\\/]+/).filter(Boolean))
  return paths.map((p, i) => {
    const name = parts[i].at(-1) ?? p
    const twice = parts.filter((x) => x.at(-1) === name).length > 1
    return twice ? parts[i].slice(-2).join(p.includes('\\') ? '\\' : '/') : name
  })
}
const plain = (dir: string) => dir.replace(/[\\/]+$/, '')
export const samePlace = (a: string, b: string) => plain(a) === plain(b)
export const joined = (folder: string, name: string) => {
  const mark = folder.includes('\\') || /^[a-z]:/i.test(folder) ? '\\' : '/'
  return folder.replace(/[\\/]+$/, '') + mark + name
}
