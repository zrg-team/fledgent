import type { Task } from './model'

export type TaskEdge = { from: string; to: string; kind: 'child' | 'needs' | 'related' }
/** Tasks that belong together, in columns from left to right. */
export type TaskGroup = Task[][]

/** Every link between these tasks once, from what comes first to what follows. */
function edgesOf(tasks: readonly Task[]): TaskEdge[] {
  const here = new Set(tasks.map((t) => t.name)),
    joined = new Set<string>(),
    edges: TaskEdge[] = []
  const add = (from: string, to: string, kind: TaskEdge['kind']) => {
    const pair = from < to ? from + ' ' + to : to + ' ' + from
    if (from === to || !here.has(from) || !here.has(to) || joined.has(pair)) return
    joined.add(pair)
    edges.push({ from, to, kind })
  }
  for (const t of tasks) if (t.parent) add(t.parent, t.name, 'child')
  for (const t of tasks) for (const name of t.needs) add(name, t.name, 'needs')
  for (const t of tasks) for (const name of t.related) add(t.name, name, 'related')
  return edges
}

const push = (map: Map<string, string[]>, key: string, value: string) => {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

/**
 * Where all tasks of a board stand on its map. Those with links form groups: a parent or a
 * prerequisite is in a column left of what follows it. The others are `alone`. Files that somebody has
 * edited can link in a circle. Then one link of it goes back, and nothing else changes.
 */
export function mapTasks(tasks: readonly Task[]) {
  const edges = edgesOf(tasks)
  const next = new Map<string, string[]>(),
    before = new Map<string, string[]>(),
    linked = new Map<string, string[]>()
  const leads = (from: string, to: string) => {
    const seen = new Set([from]),
      open = [from]
    for (let at = open.pop(); at; at = open.pop()) {
      if (at === to) return true
      for (const x of next.get(at) ?? []) if (!seen.has(x)) open.push((seen.add(x), x))
    }
    return false
  }
  for (const { from, to } of edges) {
    push(linked, from, to)
    push(linked, to, from)
    if (leads(to, from)) continue
    push(next, from, to)
    push(before, to, from)
  }

  const columns = new Map<string, number>()
  const columnOf = (name: string): number => {
    const known = columns.get(name)
    if (known !== undefined) return known
    const at = Math.max(-1, ...(before.get(name) ?? []).map(columnOf)) + 1
    columns.set(name, at)
    return at
  }
  for (const name of linked.keys()) columnOf(name)
  // What starts a line stands right before the first task that waits for it, not far to the left.
  for (const name of linked.keys()) {
    const after = next.get(name)
    if (after && !before.has(name)) columns.set(name, Math.min(...after.map((x) => columns.get(x)!)) - 1)
  }

  const byName = new Map(tasks.map((t) => [t.name, t])),
    placed = new Set<string>(),
    groups: TaskGroup[] = []
  for (const { name } of tasks) {
    if (!linked.has(name) || placed.has(name)) continue
    placed.add(name)
    const names = [name]
    for (const at of names)
      for (const x of linked.get(at)!) if (!placed.has(x)) names.push((placed.add(x), x))
    const mine = new Set(names),
      group: string[][] = []
    for (const t of tasks) if (mine.has(t.name)) (group[columns.get(t.name)!] ??= []).push(t.name)
    const rows = group.filter(Boolean)
    // Next to what they are linked with, so that few lines cross.
    const align = (row: string[], beside: string[], links: Map<string, string[]>) => {
      const turn = new Map(beside.map((x, i) => [x, i])),
        old = new Map(row.map((x, i) => [x, i]))
      const middle = (x: string) => {
        const at = (links.get(x) ?? []).flatMap((y) => turn.get(y) ?? [])
        return at.length ? at.reduce((a, b) => a + b) / at.length : old.get(x)!
      }
      row.sort((a, b) => middle(a) - middle(b) || old.get(a)! - old.get(b)!)
    }
    for (let round = 0; round < 2; round++) {
      for (let i = 1; i < rows.length; i++) align(rows[i]!, rows[i - 1]!, before)
      for (let i = rows.length - 2; i >= 0; i--) align(rows[i]!, rows[i + 1]!, next)
    }
    groups.push(rows.map((row) => row.map((x) => byName.get(x)!)))
  }
  return { groups, edges, alone: tasks.filter((t) => !linked.has(t.name)) }
}
