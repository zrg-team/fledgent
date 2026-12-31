import type { AgentTerminal, Client, ElsewhereSession, StoredSession } from '@fledgent/contracts'
import { groupOf, outsideMood } from './list'
import { moodOf } from './model'

/** The sessions that no member of the team has. */
export const nobody = 'main'
export const states = ['waiting', 'working', 'ready', 'finished'] as const
export const spans = ['today', 'week', 'month', 'older'] as const
export type State = (typeof states)[number]
export type Span = (typeof spans)[number]

/** What the list of sessions is narrowed to. All of it has to fit. */
export type Filter = {
  project?: string
  /** A member of the team of that project, or `nobody`. */
  member?: string
  client?: Client
  state?: State
  /** When something happened in it for the last time. */
  span?: Span
}
export const isNarrow = (f: Filter) => Object.values(f).some(Boolean)

const days = { today: 0, week: 6, month: 29, older: 29 }
/** The moments that a span begins and ends at. It begins with a whole day. */
export function boundsOf(span: Span | undefined, now = Date.now()): { after?: number; before?: number } {
  if (!span) return {}
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  // A day can have 23 or 25 hours, so the calendar counts.
  start.setDate(start.getDate() - days[span])
  return { [span === 'older' ? 'before' : 'after']: start.getTime() }
}

/** What a filter looks at. `member` is missing where nobody knows it. */
export type Facts = {
  project: string | null
  member?: string
  client: Client
  state: State
  at: number
}
/** Whatever waits or works does so now, however long ago it began. */
const since = (state: State, at: number) => (state === 'ready' || state === 'finished' ? at : Infinity)
export function factsHere(x: AgentTerminal): Facts {
  const state = x.ended ? 'finished' : groupOf(moodOf(x))
  const at = since(state, x.ended?.at ?? (x.look?.since || x.since))
  return { project: x.agent, member: x.member ?? nobody, client: x.client, state, at }
}
export function factsAway(x: ElsewhereSession): Facts {
  const state = groupOf(outsideMood(x))
  return { project: x.agent ?? null, client: x.client, state, at: since(state, x.since) }
}
export const factsStored = (s: StoredSession): Facts => ({
  ...{ project: s.agent, member: s.member ?? nobody, client: s.client },
  ...{ state: 'finished', at: s.used },
})

/** The parts of a filter that leave a session out. */
export function against(f: Filter, x: Facts, bounds = boundsOf(f.span)): (keyof Filter)[] {
  const { after = 0, before } = bounds
  const no: (keyof Filter)[] = []
  if (f.project && x.project !== f.project) no.push('project')
  if (f.member && x.member && x.member !== f.member) no.push('member')
  if (f.client && x.client !== f.client) no.push('client')
  if (f.state && x.state !== f.state) no.push('state')
  if (x.at < after || (before !== undefined && x.at >= before)) no.push('span')
  return no
}
/** Tells of many sessions whether they fit. */
export function fitting(f: Filter): (x: Facts) => boolean {
  if (!isNarrow(f)) return () => true
  const bounds = boundsOf(f.span)
  return (x) => !against(f, x, bounds).length
}
/** The same filter without some of its parts. A member is always one of a project. */
export function widened({ ...f }: Filter, parts: (keyof Filter)[]): Filter {
  for (const part of parts) {
    delete f[part]
    if (part === 'project') delete f.member
  }
  return f
}
