import type { AgentTerminal, ElsewhereSession, Live } from '@fledgent/contracts'
import { useMemo } from 'react'
import type { Ctx } from '../../app/context'
import { demo } from '../../services/api'
import { outsideMood } from './list'
import { keyOf, moodOf, type Spot } from './model'

/** The same as `ctx`, with only the sessions of the open project. */
export function useOwn(ctx: Ctx): Ctx {
  const { terminals, outside } = ctx,
    { id } = ctx.a
  const list = useMemo(() => terminals.list.filter((x) => x.agent === id), [terminals.list, id])
  const others = useMemo(() => outside.list.filter((x) => x.agent === id), [outside.list, id])
  const { spot } = terminals
  /** What was chosen elsewhere can belong to another project, or has moved meanwhile. */
  function has(spot: Spot) {
    if (spot.kind === 'task') return list.some((x) => x.id === spot.terminal)
    if (spot.kind === 'outside') return others.some((x) => keyOf(x) === spot.name)
    const { client, key } = spot.session
    return (
      !list.some((x) => x.client === client && x.resume === key) && !others.some(sameAs(spot.session))
    )
  }
  // When everything runs in other windows, the page starts with the newest one of those.
  const first =
    !terminals.explicit && list.every((x) => x.run) && others[0] ? keyOf(others[0]) : undefined
  const start = useMemo<Spot | undefined>(
    () => (first ? { kind: 'outside', name: first } : undefined),
    [first],
  )
  return {
    ...ctx,
    terminals: { ...terminals, list, spot: spot && has(spot) ? spot : start },
    outside: { ...outside, list: others },
  }
}
const sameAs = (s: { client: ElsewhereSession['client']; key: string }) => (x: ElsewhereSession) =>
  keyOf(x) === keyOf(s)

export type Running = { count: number; waiting: number }
/**
 * How many sessions of the open project run now, in the app and in other windows. The list of
 * those in other windows is only kept up to date on its page. On the others `live` has them.
 */
export function runningIn({ a, terminals, outside }: Ctx, onPage: boolean, live?: Live): Running {
  const here = terminals.list.filter((x) => !x.ended),
    own = here.filter((x) => x.agent === a.id)
  const others =
    demo || (onPage && outside.ready)
      ? outside.list.filter((x) => x.agent === a.id && !x.copy)
      : (live?.sessions ?? []).filter(
          (s) => !s.terminal && !here.some((x) => x.client === s.client && x.resume === s.key),
        )
  return {
    count: own.length + others.length,
    waiting:
      own.filter((x) => moodOf(x) === 'waiting').length +
      others.filter((x) => x.state === 'waiting').length,
  }
}

/** What stands beside an agent in the main menu: one of its sessions waits for the user, or one works. */
export function signOf(
  agent: string,
  here: AgentTerminal[],
  outside: ElsewhereSession[],
): 'waiting' | 'working' | undefined {
  const moods = [
    ...here.filter((x) => x.agent === agent).map(moodOf),
    ...outside.filter((x) => x.agent === agent && !x.copy).map(outsideMood),
  ]
  return moods.includes('waiting') ? 'waiting' : moods.includes('working') ? 'working' : undefined
}
