import type { Client } from '@fledgent/contracts'
import { daysAgo, recent } from '../../lib/dates'
import { columnOf, ref, type Column, type Task } from '../tasks/model'

export type Breakdown = 'client' | 'owner' | 'project' | 'priority'

// Keep the evidence for each task without retaining task bodies or session titles.
export function outcome(project: string, task: Task, columns: Column[]) {
  const runs = new Map<string, { client: Client; at: number }>()
  for (const run of task.runs) {
    const key = ref(run)
    if (!runs.has(key) || runs.get(key)!.at < run.at) runs.set(key, { client: run.client, at: run.at })
  }
  const history = [...runs.values()]
  const stage = columnOf(columns, task.state).stage
  const waiting = stage === 'done' ? [] : task.needs
  const unchecked = task.checks.find((c) => !c.ok)?.text
  return {
    project,
    name: task.name,
    title: task.title,
    owners: task.owners,
    priority: task.priority,
    stage,
    blocked: !!waiting.length,
    waiting,
    unchecked: unchecked && (unchecked.length > 160 ? unchecked.slice(0, 160) + '…' : unchecked),
    history,
    clients: [...new Set(history.map((r) => r.client))],
    runs: runs.size,
    steps: task.checks.length,
    checked: task.checks.filter((c) => c.ok).length,
  }
}
export type Outcome = ReturnType<typeof outcome>

export const slices = {
  all: (_r: Outcome) => true,
  solved: (r: Outcome) => r.stage === 'done',
  working: (r: Outcome) => r.stage === 'in-progress',
  todo: (r: Outcome) => r.stage === 'todo',
  single: (r: Outcome) => r.stage === 'done' && r.runs === 1,
  repeat: (r: Outcome) => r.stage === 'done' && r.runs > 1,
  complete: (r: Outcome) => r.stage === 'done' && r.steps > 0 && r.checked === r.steps,
  gaps: (r: Outcome) => r.stage === 'done' && r.checked < r.steps,
  missing: (r: Outcome) => r.stage === 'done' && !r.steps,
  blocked: (r: Outcome) => r.blocked,
  shared: (r: Outcome) => r.clients.length > 1,
}
export type Slice = keyof typeof slices

export function results(rows: Outcome[]) {
  let solved = 0,
    working = 0,
    linked = 0,
    single = 0,
    lists = 0,
    complete = 0,
    blocked = 0,
    shared = 0
  for (const row of rows) {
    if (row.blocked) blocked++
    if (slices.shared(row)) shared++
    if (slices.working(row)) working++
    if (!slices.solved(row)) continue
    solved++
    if (row.runs) linked++
    if (slices.single(row)) single++
    if (row.steps) lists++
    if (slices.complete(row)) complete++
  }
  return { total: rows.length, solved, working, linked, single, lists, complete, blocked, shared }
}
export type Summary = ReturnType<typeof results>
type Group = { key: string; client?: Client; owner?: string; rows: Outcome[] }

/** A period selects tasks with activity, never inferred completion dates. All linked
 * runs still count when deciding whether a solve took just one recorded run. */
export function compare(rows: Outcome[], by: Breakdown, days: number) {
  const from = daysAgo(days - 1),
    until = daysAgo(-1)
  const groups = new Map<string, Group>()
  const included: Outcome[] = []
  for (const row of rows) {
    let participants = row.clients
    if (days) {
      if (!row.history.some((r) => r.at >= from && r.at < until)) continue
      if (by === 'client' && row.clients.length > 1) {
        participants = row.clients.filter((c) =>
          row.history.some((r) => r.client === c && r.at >= from && r.at < until),
        )
      }
    }
    included.push(row)
    function add(key: string, client?: Client, owner?: string) {
      if (!groups.has(key)) groups.set(key, { key, client, owner, rows: [] })
      groups.get(key)!.rows.push(row)
    }
    if (by === 'project') add(row.project)
    else if (by === 'priority') add(row.priority)
    else if (by === 'owner') {
      // Assignees are project-local. Two team members can have the same name.
      for (const owner of row.owners)
        add(JSON.stringify([row.project, owner.toLowerCase()]), undefined, owner)
      if (!row.owners.length) add('')
    } else {
      for (const client of participants) add(client, client)
      if (!participants.length) add('')
    }
  }
  return {
    rows: included,
    sum: results(included),
    groups: [...groups.values()]
      .map((group) => ({
        ...group,
        sum: results(group.rows),
        // Keep a task shared even if its second participant ran outside the period.
        solo: group.client ? results(group.rows.filter((r) => r.clients.length === 1)) : undefined,
      }))
      .sort((a, b) => b.sum.solved - a.sum.solved || b.sum.total - a.sum.total),
  }
}
export type Comparison = ReturnType<typeof compare>

/** A task with three runs on Monday and one on Tuesday appears once on each day,
 * and only once in the total for the whole window. */
export function activity(rows: Outcome[], days: number) {
  const dates = recent(days * 2)
  // Reuse local midnight boundaries for every run, including days with a clock change.
  const buckets = dates.map((day, i) => ({
    day,
    from: daysAgo(dates.length - 1 - i),
    tasks: new Set<Outcome>(),
    runs: 0,
  }))
  const until = daysAgo(-1)
  for (const row of rows)
    for (const run of row.history) {
      if (!(run.at >= buckets[0].from && run.at < until)) continue
      let low = 0,
        high = buckets.length
      while (low + 1 < high) {
        const middle = (low + high) >>> 1
        if (run.at < buckets[middle].from) high = middle
        else low = middle
      }
      const bucket = buckets[low]
      bucket.tasks.add(row)
      bucket.runs++
    }
  const list = buckets.map((b) => ({ day: b.day, rows: [...b.tasks], runs: b.runs }))
  const period = (bars: typeof list) => ({
    bars,
    tasks: new Set(bars.flatMap((b) => b.rows)).size,
    runs: bars.reduce((n, b) => n + b.runs, 0),
  })
  return { current: period(list.slice(days)), previous: period(list.slice(0, days)) }
}
