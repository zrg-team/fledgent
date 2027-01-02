import { each, type LiveSession } from '@fledgent/contracts'
import type { Task } from '../tasks/model'

/** Index once per board change. A task may have many runs, including runs by different clients. */
export function taskIndex(tasks: Task[]) {
  const byClient = each(() => ({
    total: 0,
    terminals: new Map<string, Set<string>>(),
    sessions: new Map<string, Set<string>>(),
  }))
  function link(index: Map<string, Set<string>>, key: string, name: string) {
    if (!index.has(key)) index.set(key, new Set())
    index.get(key)!.add(name)
  }
  for (const task of tasks) {
    const seen = new Set()
    for (const { client, id, key } of task.runs) {
      const counts = byClient[client]
      if (!seen.has(client)) counts.total++
      seen.add(client)
      link(counts.terminals, id, task.name)
      if (key) link(counts.sessions, key, task.name)
    }
  }
  return byClient
}

type Session = Pick<LiveSession, 'client' | 'terminal' | 'key' | 'state' | 'id'>

/** An open conversation can be idle. Count only tasks with work or a pending question. */
export function workload(index: ReturnType<typeof taskIndex>, runs: Session[]) {
  const now = each(() => ({ sessions: 0, active: new Set<string>() }))
  for (const { client, terminal, id, key, state } of runs) {
    const here = now[client]
    here.sessions++
    if (state !== 'working' && state !== 'waiting') continue
    const { terminals, sessions } = index[client]
    terminals.get(terminal ?? id)?.forEach((name) => here.active.add(name))
    if (key) sessions.get(key)?.forEach((name) => here.active.add(name))
  }
  return each((c) => ({
    total: index[c].total,
    active: now[c].active.size,
    sessions: now[c].sessions,
  }))
}
