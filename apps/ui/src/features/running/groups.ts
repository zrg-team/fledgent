import type { LiveSession, LiveTree } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { programOf } from '../terminals/model'
import { branches, servers, type Branch, type Session, type Task } from './model'
import { filesPort, serversPort, taskPort } from './nodes'
import { isOwnRun } from './ownRuns'

export type Host = {
  id: string
  name: string
  sessions: string[]
  count: number
  working: boolean
}

/** An editor may own a terminal too. Only a Fledgent terminal ID proves that it runs here. */
export function originOf(s: LiveSession, t: Translator) {
  if (s.terminal) return { id: 'host:fledgent', name: 'Fledgent' }
  if (s.host === 'agent') return { id: 'host:agent', name: t('running.hostAgent') }
  const app = s.app?.trim().toLowerCase()
  if (app) return { id: 'app:' + encodeURIComponent(app), name: programOf(app)! }
  if (s.host === 'terminal' || s.closes) return { id: 'host:terminal', name: t('running.hostTerminal') }
  return { id: 'host:unknown', name: t('running.hostUnknown') }
}

export type Place = {
  id: string
  tree?: LiveTree
  missing?: string
  more: number
  expanded: boolean
  /** A task can work here while the session that started it stays in another checkout. */
  linked: string[]
  sessions: string[]
  count: number
}

export const treePort = (id: string) => 'worktree:' + encodeURIComponent(id)

export function* acrossTrees(sessions: Session[]) {
  for (const s of sessions) {
    if (s.ended) continue
    for (const task of s.tasks) {
      if (task.tree && task.tree !== s.tree && !task.ended) yield { s, task, tree: task.tree }
    }
  }
}

const activeTimer = (task: Task) => task.kind === 'timer' && !task.ended

/** Group by checkout identity. A run of our own uses a private folder. */
export function groupSessions(
  sessions: Session[],
  trees: LiveTree[],
  t: Translator,
  expanded: ReadonlySet<string> = new Set(),
  selected?: string,
  revealed?: ReadonlySet<string>,
) {
  const byTree = new Map(trees.map((tree) => [tree.id, tree]))
  const places = new Map<string, Place>()
  const hosts = new Map<string, Host>()
  const sources = new Map<string, Host>()
  function placeOf(id: string, key: string | null) {
    let place = places.get(id)
    if (!place) {
      const tree = key ? byTree.get(key) : undefined
      place = {
        id,
        tree,
        missing: (!tree && key) || undefined,
        sessions: [],
        linked: [],
        count: 0,
        more: 0,
        expanded: expanded.has(id),
      }
      places.set(id, place)
    }
    return place
  }
  for (const s of sessions) {
    const origin = originOf(s, t)
    let host = hosts.get(origin.id)
    if (!host) {
      host = { ...origin, sessions: [], count: 0, working: false }
      hosts.set(host.id, host)
    }
    sources.set(s.id, host)
    const id = isOwnRun(s) ? 'runs' : s.tree ? treePort(s.tree) : 'project'
    const place = placeOf(id, s.tree)
    place.sessions.push(s.id)
    // Keep the row while it leaves, but never count it as running.
    if (!s.ended) {
      host.count++
      place.count++
      host.working ||= s.state === 'working'
    }
  }
  // Leave timers, requests for attention and open details visible in large checkouts.
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const hidden = new Map<string, string>()
  for (const place of places.values()) {
    const visible: string[] = []
    const folded = new Set<Host>()
    for (const id of place.sessions) {
      const host = sources.get(id)!
      const s = byId.get(id)!
      const keep =
        place.count <= 10 ||
        visible.length < 6 ||
        s.ended ||
        s.state === 'waiting' ||
        s.tasks.some(activeTimer) ||
        id === selected ||
        revealed?.has(id)
      if (!keep) place.more++
      if (keep || place.expanded) host.sessions.push(id)
      else {
        folded.add(host)
        hidden.set(id, morePort(place.id))
      }
      if (keep) visible.push(id)
    }
    if (folded.size) {
      place.sessions = visible
      for (const host of folded) host.sessions.push(morePort(place.id))
    }
  }
  if (trees.length) {
    for (const { s, tree } of acrossTrees(sessions)) {
      if (byTree.has(tree)) placeOf(treePort(tree), tree).linked.push(hidden.get(s.id) ?? s.id)
    }
  }
  // Keep the project first and background runs last, even as activity changes.
  const rank = (place: Place) => (place.id === 'project' ? 0 : place.id === 'runs' ? 2 : 1)
  return {
    places: [...places.values()].sort((a, b) => rank(a) - rank(b)),
    hosts: [...hosts.values()],
    sources,
  }
}

// Keep the file summary and MCP servers in sight even with a long workflow.
const limit = 3
export const morePort = (id: string) => id + '/:more'

export type Row = {
  id: string
  s: Session
  shown: Branch[]
  hasServers: boolean
  to: string
  more: number
  expanded: boolean
  selectedBeyondLimit: boolean
}
export function rowOf(s: Session, expanded: boolean, selected?: string, uncommitted = false): Row {
  const all = branches(s)
  const total = all.reduce((n, b) => n + 1 + b.kids.length, 0)
  // A live timer and the tasks connecting it to its session are always on the map.
  // Keep the usual preview of other work, including when a timer is added or removed.
  const timers = s.tasks.filter(activeTimer)
  const pinned = new Set<string>()
  if (timers.length) {
    const byId = new Map(s.tasks.map((task) => [task.id, task]))
    for (let task of timers) {
      while (!pinned.has(task.id)) {
        pinned.add(task.id)
        const parent = task.parent && byId.get(task.parent)
        if (!parent || parent.kind === 'server') break
        task = parent
      }
    }
    all.sort((a, b) => Number(pinned.has(b.task.id)) - Number(pinned.has(a.task.id)))
  }
  const hidden = total - pinned.size - limit
  const more = hidden > 1
  const first: Branch[] = []
  if (more) {
    let left = limit
    const keep = (task: Task) => {
      if (pinned.has(task.id)) return true
      if (!left) return false
      left--
      return true
    }
    for (const { task, kids } of all) {
      if (keep(task)) first.push({ task, kids: kids.filter((kid) => keep(kid.task)) })
    }
  }
  const selectedBeyondLimit =
    more &&
    !!selected &&
    !first.some(({ task, kids }) => task.id === selected || kids.some((k) => k.task.id === selected)) &&
    s.tasks.some((task) => task.id === selected && task.kind !== 'server')
  const open = more && (expanded || selectedBeyondLimit)
  const shown = more && !open ? first : all
  const hasServers = servers(s).length > 0
  const to = [
    ...shown.map(({ task }) => taskPort(s.id, task.id) + (task.ended ? '~' : '')),
    ...(more ? [morePort(s.id) + '~'] : []),
    ...(s.files.length || uncommitted ? [filesPort(s.id) + '~'] : []),
    ...(hasServers ? [serversPort(s.id) + '~'] : []),
  ].join(' ')
  return {
    id: s.id,
    s,
    shown,
    hasServers,
    to,
    selectedBeyondLimit,
    more: more ? hidden : 0,
    expanded: open,
  }
}
