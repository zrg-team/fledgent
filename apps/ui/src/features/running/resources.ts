import type { Live, LiveLoad, LiveProcess } from '@fledgent/contracts'
import type { Session, Task } from './model'

/** The only way a total is made, so every total is the sum of the rows that people can see. */
export const sumOf = (list: Pick<LiveProcess, 'cpu' | 'memory' | 'threads'>[]): LiveLoad =>
  list.reduce<LiveLoad>(
    (all, p) => ({
      cpu: all.cpu + p.cpu,
      memory: all.memory + p.memory,
      threads: all.threads + p.threads,
      count: all.count + 1,
    }),
    { cpu: 0, memory: 0, threads: 0, count: 0 },
  )

export type Group = {
  /** The task they belong to. Absent for the client itself. */
  id: string | null
  task?: Task
  list: { p: LiveProcess; depth: number }[]
  sum: LiveLoad
}
/** The client itself first, and then what it has started, the largest first. */
export function groupsOf(s: Session): Group[] {
  const by = new Map<string | null, LiveProcess[]>()
  for (const p of s.processes) by.set(p.task, [...(by.get(p.task) ?? []), p])
  return [...by]
    .map(([id, list]) => ({
      id,
      task: s.tasks.find((x) => x.id === id),
      list: inOrder(list),
      sum: sumOf(list),
    }))
    .sort((a, b) => Number(!!a.id) - Number(!!b.id) || b.sum.memory - a.sum.memory)
}
/** Each program stands below the one that started it. */
function inOrder(list: LiveProcess[]) {
  const here = new Set(list.map((p) => p.pid))
  const below = (parent: number | null, depth: number): Group['list'] =>
    list
      .filter((p) => (parent === null ? !p.parent || !here.has(p.parent) : p.parent === parent))
      .flatMap((p) => [{ p, depth }, ...below(p.pid, depth + 1)])
  return below(null, 0)
}
export const ofTask = (s: Session, id: string) => s.processes.filter((p) => p.task === id)

/** Everything in the folder: the sessions, and what nobody here has started. */
export function wholeOf(live: Live, sessions: Session[]): LiveLoad {
  const here = sessions.filter((s) => !s.ended)
  return outsideOf(live, sumOf(here.flatMap((s) => s.processes)))
}
/** What nobody here has started, together with `own`. */
export const outsideOf = (live: Live, own = sumOf([])) =>
  live.programs.reduce<LiveLoad>(
    (all, { load }) => ({
      cpu: all.cpu + load.cpu,
      memory: all.memory + load.memory,
      threads: all.threads + load.threads,
      count: all.count + load.count,
    }),
    own,
  )
