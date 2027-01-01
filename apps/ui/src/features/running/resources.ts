import type { Live, LiveContainers, LiveLoad, LiveProcess } from '@fledgent/contracts'
import { loadOfAll } from './containers'
import type { Session, Task } from './model'
import { isOwnRun } from './ownRuns'

/** A program counts once. A run of Fledgent and an outside program report their whole group. */
function add(all: LiveLoad, part: LiveLoad | LiveProcess) {
  all.cpu += part.cpu
  all.memory += part.memory
  all.threads += part.threads
  all.count += 'count' in part ? part.count : 1
  return all
}

export const sumOf = (list: LiveProcess[]): LiveLoad =>
  list.reduce<LiveLoad>(add, { cpu: 0, memory: 0, threads: 0, count: 0 })

/** The card, stop confirmation and details count the same processes, even for an aggregated run. */
export function loadOf(s: Session): LiveLoad {
  if (s.ended) return sumOf([])
  return isOwnRun(s) ? s.load : sumOf(s.processes)
}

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
  for (const p of s.processes) {
    const list = by.get(p.task)
    if (list) list.push(p)
    else by.set(p.task, [p])
  }
  const tasks = new Map(s.tasks.map((task) => [task.id, task]))
  return [...by]
    .map(([id, list]) => ({
      id,
      task: id === null ? undefined : tasks.get(id),
      list: inOrder(list),
      sum: sumOf(list),
    }))
    .sort((a, b) => Number(!!a.id) - Number(!!b.id) || b.sum.memory - a.sum.memory)
}
/** Each program stands below the one that started it. A parent in another group is not repeated. */
function inOrder(list: LiveProcess[]) {
  const here = new Set(list.map((p) => p.pid))
  const children = new Map<number, LiveProcess[]>()
  const roots: LiveProcess[] = []
  for (const p of list) {
    if (p.parent === null || !here.has(p.parent)) roots.push(p)
    else {
      const kids = children.get(p.parent)
      if (kids) kids.push(p)
      else children.set(p.parent, [p])
    }
  }
  // A reused PID can leave a cycle. Keep every row counted in the group total visible once.
  const out: Group['list'] = []
  const stack: Group['list'] = []
  const append = (root: LiveProcess) => {
    stack.push({ p: root, depth: 0 })
    while (stack.length) {
      const row = stack.pop()!
      if (!here.delete(row.p.pid)) continue
      out.push(row)
      const kids = children.get(row.p.pid)
      if (kids)
        for (let i = kids.length - 1; i >= 0; i--) stack.push({ p: kids[i], depth: row.depth + 1 })
    }
  }
  roots.forEach(append)
  if (here.size) for (const p of list) if (here.has(p.pid)) append(p)
  return out
}
export const ofTask = (s: Session, id: string) => s.processes.filter((p) => p.task === id)

/**
 * Everything in the folder: the sessions, what nobody here has started, and the containers. `count` stays
 * the number of programs, because a container is none.
 */
export function wholeOf(live: Live, sessions: Session[], seen?: LiveContainers): LiveLoad {
  const all = outsideOf(live)
  for (const s of sessions) if (!s.ended) add(all, loadOf(s))
  const { cpu, memory, threads } = loadOfAll(seen)
  return {
    count: all.count,
    cpu: all.cpu + cpu,
    memory: all.memory + memory,
    threads: all.threads + threads,
  }
}

export const outsideOf = (live: Live) =>
  live.programs.reduce((all, { load }) => add(all, load), sumOf([]))
