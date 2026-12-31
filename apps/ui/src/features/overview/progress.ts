import { columnOf, priorities, type Column, type Task } from '../tasks/model'

/** Custom columns share the board's three stages. A missing dependency still blocks its task. */
export function progressOf(items: Task[], columns: Column[]) {
  const done = new Set<string>()
  const open = []
  let working = 0
  for (const task of items) {
    const stage = columnOf(columns, task.state).stage
    if (stage === 'done') {
      done.add(task.name)
      continue
    }
    const active = stage === 'in-progress'
    if (active) working++
    open.push({ task, active, rank: priorities.indexOf(task.priority) })
  }
  const rows = open.map((row) => ({
    ...row,
    blocked: row.task.needs.some((name) => !done.has(name)),
  }))
  // Prefer work already under way, then the highest priority. Ties keep the board order.
  rows.sort((a, b) => Number(b.active) - Number(a.active) || b.rank - a.rank)
  return {
    total: items.length,
    done: done.size,
    working,
    todo: open.length - working,
    blocked: rows.filter((x) => x.blocked).length,
    first: rows.slice(0, 2),
  }
}
