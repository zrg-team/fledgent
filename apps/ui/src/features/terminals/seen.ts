import type { AgentTerminal, ElsewhereSession, LiveSession } from '@fledgent/contracts'
import type { AppCtx, Ctx } from '../../app/context'
import { outsideMood } from './list'
import { keyOf, moodOf, nameOf, titleOf, type Mood } from './model'

/** A session in the app or in another window, with what a short line about it needs. */
export type Seen = {
  key: string
  agent?: string
  title: string
  mood: Mood
  /** Since when it is like this. */
  since: number
  /** It has finished while nobody was looking. */
  fresh: boolean
  /** One of the two, depending on where it runs. */
  here?: AgentTerminal
  there?: ElsewhereSession
}

export const isOver = (mood: Mood) => mood === 'ended' || mood === 'stopped' || mood === 'failed'
/** What needs the user comes first, and what has ended last. */
const place = ({ mood, fresh }: Seen) =>
  mood === 'waiting' ? 0 : mood === 'working' ? 1 : fresh ? 2 : isOver(mood) ? 4 : 3

/** All sessions that the app knows, or only those of an agent. The one that matters most comes first. */
export function seenIn({ terminals, outside }: Pick<AppCtx, 'terminals' | 'outside'>, agent?: string) {
  const list: Seen[] = [
    ...terminals.list.map((x) => ({
      here: x,
      key: x.id,
      agent: x.agent,
      title: nameOf(x),
      mood: moodOf(x),
      since: x.ended?.at ?? (x.look?.since || x.since),
      fresh: terminals.fresh.has(x.id),
    })),
    // One with a copy in the app goes on there.
    ...outside.list
      .filter((x) => !x.copy)
      .map((x) => ({
        there: x,
        key: keyOf(x),
        agent: x.agent,
        title: titleOf(x),
        mood: outsideMood(x),
        since: x.since || x.started,
        fresh: false,
      })),
  ]
  return list
    .filter((x) => !agent || x.agent === agent)
    .sort((a, b) => place(a) - place(b) || b.since - a.since)
}

/** Shows a session, wherever it runs. */
export function showSeen(ctx: AppCtx, { here, there }: Seen) {
  if (here) return ctx.openTerminal(here.id)
  if (there) ctx.lookAt(there)
}

/** Open one session from the project map, leaving its client where it is. */
export function showLive(
  ctx: Ctx,
  { terminal, client, key }: Pick<LiveSession, 'terminal' | 'client' | 'key'>,
) {
  // The side-by-side view does not show sessions in other windows.
  ctx.terminals.setView('one')
  if (terminal) return ctx.openTerminal(terminal)
  if (key) {
    const other = ctx.outside.list.find((x) => x.client === client && x.key === key)
    if (other) return ctx.lookAt(other)
    // Running can see a new session before the list of other windows refreshes.
    ctx.terminals.look({ kind: 'outside', name: keyOf({ client, key }) })
  }
  ctx.go('agentTerminals')
}
