import { parseDocument, stringify } from 'yaml'
import {
  clients,
  type AgentTerminal,
  type Client,
  type ElsewhereSession,
  type StoredSession,
  type WorkFile,
  type ViewRow,
} from '@fledgent/contracts'
export { runOf, previous, external } from './runs'

export const boardFile = 'fledgent-board.md'
export const stages = ['todo', 'in-progress', 'done'] as const
export type Stage = (typeof stages)[number]
export type Column = { id: string; title?: string; stage: Stage }
export const unplaced: Column = { id: 'none', stage: 'todo' }
export const initialColumns: Column[] = [unplaced, ...stages.map((stage) => ({ id: stage, stage }))]
export const columnOf = (columns: Column[], id: string) => columns.find((x) => x.id === id) ?? unplaced
export const completed = (t: Task, columns: Column[]) => columnOf(columns, t.state).stage === 'done'
export function columnId(title: string, columns: Column[]) {
  const stem =
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'status'
  let id = stem
  for (let n = 2; columns.some((x) => x.id === id); n++) id = stem + '-' + n
  return id
}
export const priorities = ['Lowest', 'Low', 'Medium', 'High', 'Urgent'] as const
export type Priority = (typeof priorities)[number]
// Keep the original six automatic colors stable when the picker grows.
export const automaticColors = ['blue', 'green', 'violet', 'amber', 'red', 'gray'] as const
export const tagColors = [
  'red',
  'coral',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'mint',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'pink',
  'rose',
  'gray',
] as const
export type TagColor = (typeof tagColors)[number] | `#${string}`
export function tagColor(input: unknown): TagColor | undefined {
  if (typeof input === 'string' && /^#[a-f0-9]{6}$/i.test(input)) return input as TagColor
  return tagColors.find((c) => c === input)
}
export function moveColumn(columns: Column[], from: string, to: string) {
  const start = columns.findIndex((x) => x.id === from)
  const end = columns.findIndex((x) => x.id === to)
  if (start < 1 || end < 1 || start === end) return columns
  const next = columns.slice()
  next.splice(start, 1)
  next.splice(end, 0, columns[start])
  return next
}
export const people = ['You', ...clients]
export type Run = {
  id: string
  key?: string
  client: Client
  title: string
  at: number
}
export type Source = Run & {
  terminal?: AgentTerminal
  stored?: StoredSession
  outside?: ElsewhereSession
}
export type Task = {
  name: string
  title: string
  description: string
  state: string
  priority: Priority
  owners: string[]
  tags: string[]
  checks: { text: string; ok: boolean; session?: string }[]
  parent?: string
  needs: string[]
  related: string[]
  runs: Run[]
  suffix: string
  raw?: string
}
export type Handoff = {
  name: string
  run: Run
  body: string
  sequence: number
  saved: number
  tasks: string[]
  /** A task can opt out of the implicit link from its source session. */
  excluded?: string[]
  linked: string[]
  used: string[]
  raw?: string
}
export const taskId = (name: string) => Number(name.slice(2, -3))
export const filename = (id: number) => 't-' + String(id).padStart(3, '0') + '.md'
export const blank = (name: string, state = unplaced.id): Task => ({
  name,
  title: '',
  description: '',
  state,
  priority: 'Medium',
  owners: [],
  tags: [],
  checks: [],
  needs: [],
  related: [],
  runs: [],
  suffix: '',
})
// Only the child records a link. Index each immutable folder snapshot once so
// rendering the board doesn't scan every other card for each parent.
const families = new WeakMap<readonly Task[], Map<string, Task[]>>()
export function childTasks(items: readonly Task[], parent: string): readonly Task[] {
  let index = families.get(items)
  if (!index) {
    index = new Map()
    for (const item of items) {
      if (!item.parent) continue
      const siblings = index.get(item.parent)
      if (siblings) siblings.push(item)
      else index.set(item.parent, [item])
    }
    families.set(items, index)
  }
  return index.get(parent) ?? []
}

export const stable = (r: Run) => (r.key ? r.client + '-' + r.key + '.md' : '')
export const reference = (r: Run): Run => ({
  id: r.id,
  client: r.client,
  key: r.key,
  title: r.title,
  at: r.at,
})
export const sameSession = (a: Run, b: Run) =>
  a.client === b.client && (a.id === b.id || (!!a.key && a.key === b.key))
export const sameRun = (a: Run, b: Run) => a.client === b.client && a.id === b.id
export const ref = (r: Run) => r.client + '/' + r.id
// A step follows its session across resumes. Before a client publishes its
// session key, keep the terminal identity in a separate namespace.
const pendingSession = (r: Run) => r.client + ':run:' + encodeURIComponent(r.id)
export const stepSession = (r: Run) => (r.key ? r.client + ':' + r.key : pendingSession(r))
export function withSessionKeys(task: Task, runs: Run[]) {
  const updated = new Map<string, string>()
  for (const r of runs) {
    if (r.key) updated.set(pendingSession(r), stepSession(r))
  }
  const checks = task.checks.map((c) => {
    const session = c.session && updated.get(c.session)
    return session ? { ...c, session } : c
  })
  return { ...task, runs, checks }
}

export function linkStep(t: Task, index: number, run?: Run): Partial<Task> {
  const checks = t.checks.map((c, i) =>
    i !== index ? c : run ? { ...c, session: stepSession(run) } : { text: c.text, ok: c.ok },
  )
  if (!run || t.runs.some((r) => sameSession(r, run))) return { checks }
  return { checks, runs: [reference(run), ...t.runs] }
}
// One immutable snapshot serves the map, task details and handoffs. A specific run
// takes precedence over a session match, even when an older source appears first.
const sourceIndexes = new WeakMap<
  readonly Source[],
  { runs: Map<string, Source>; sessions: Map<string, Source> }
>()
export function resolve(sources: readonly Source[], run: Run) {
  let index = sourceIndexes.get(sources)
  if (!index) {
    const runs = new Map<string, Source>(),
      sessions = new Map<string, Source>()
    for (const source of sources) {
      const id = ref(source)
      if (!runs.has(id)) runs.set(id, source)
      if (!source.key) continue
      const key = source.client + '/' + source.key
      if (!sessions.has(key)) sessions.set(key, source)
    }
    index = { runs, sessions }
    sourceIndexes.set(sources, index)
  }
  return (
    index.runs.get(ref(run)) ?? (run.key ? index.sessions.get(run.client + '/' + run.key) : undefined)
  )
}
// The map, details and link picker must agree on incoming as well as outgoing links.
export type Relation = 'needs' | 'blocks' | 'related'
export function taskLinks(task: Task, items: Task[]) {
  const needs = new Set(task.needs)
  const related = new Set(task.related)
  const missing = new Set([...needs, ...related])
  const edges: { x: Task; kind: Relation }[] = []
  for (const x of items) {
    missing.delete(x.name)
    if (x.name === task.name) continue
    if (needs.has(x.name)) edges.push({ x, kind: 'needs' })
    else if (x.needs.includes(task.name)) edges.push({ x, kind: 'blocks' })
    else if (related.has(x.name) || x.related.includes(task.name)) edges.push({ x, kind: 'related' })
  }
  return { edges, missing: [...missing] }
}
// Runs are newest first. Number them once, from oldest to newest within each session.
export function numberedRuns(runs: Run[]) {
  const counts = new Map<string, number>()
  return runs
    .slice()
    .reverse()
    .map((r) => {
      const key = r.client + '/' + r.key
      const number = r.key ? (counts.get(key) ?? 0) + 1 : 1
      if (r.key) counts.set(key, number)
      return { r, number }
    })
    .reverse()
}
export function blocked(t: Task, tasks: Task[], columns = initialColumns) {
  return t.needs.filter((name) => {
    const other = tasks.find((x) => x.name === name)
    return !other || !completed(other, columns)
  })
}
// Find all disabled targets in one traversal, even if hand-edited files already form a cycle.
export type LinkKind = Relation | 'child' | 'parent'
export function linkConflicts(tasks: Task[], from: string, kind: LinkKind) {
  const paths = new Map<string, string[]>()
  const seen = new Set([from])
  if (kind === 'related') return seen
  if (kind === 'parent') {
    for (const name of seen) {
      for (const child of childTasks(tasks, name)) seen.add(child.name)
    }
    return seen
  }
  for (const task of tasks) {
    if (kind === 'child') {
      if (task.parent) paths.set(task.name, [task.parent])
    } else if (kind === 'blocks') paths.set(task.name, task.needs)
    else {
      for (const need of task.needs) {
        const dependents = paths.get(need)
        if (dependents) dependents.push(task.name)
        else paths.set(need, [task.name])
      }
    }
  }
  for (const name of seen) {
    for (const next of paths.get(name) ?? []) seen.add(next)
  }
  return seen
}
const parts = (text: string) => {
  const result = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!result) throw Error('Missing frontmatter')
  const doc = parseDocument(result[1], { strict: true })
  if (doc.errors.length || doc.warnings.length) throw Error('Invalid frontmatter')
  const meta = doc.toJS({ maxAliasCount: 0 })
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw Error('Invalid metadata')
  return { doc, meta, body: text.slice(result[0].length).replace(/\r\n/g, '\n').trim() }
}
function markdown(raw: string | undefined, meta: Record<string, unknown>, body: string) {
  const original = raw && parts(raw)
  if (!original) return '---\n' + stringify(meta, { lineWidth: 0 }) + '---\n\n' + body.trim() + '\n'
  const { doc, meta: old } = original
  for (const [key, val] of Object.entries(meta)) {
    if (JSON.stringify(val) === JSON.stringify(old[key])) continue
    if (val === undefined) doc.delete(key)
    else doc.set(key, val)
  }
  return ('---\n' + doc.toString({ lineWidth: 0 }) + '---\n\n' + body.trim() + '\n').replaceAll(
    '\n',
    raw.includes('\r\n') ? '\r\n' : '\n',
  )
}
function strings(value: unknown): string[] {
  if (value == null) return []
  if (!Array.isArray(value) || value.some((s) => typeof s !== 'string')) throw Error('Invalid list')
  return value
}
// Keep stable IDs in tasks. Renaming or reordering a column only edits the board file.
export function readBoard(text: string) {
  const { meta } = parts(text)
  if (meta.type !== 'task-board' || !Array.isArray(meta.columns)) throw Error('Invalid board')
  const known = new Set([unplaced.id])
  for (const c of meta.columns) {
    if (
      !c ||
      typeof c.id !== 'string' ||
      !c.id.trim() ||
      known.has(c.id) ||
      !stages.includes(c.stage) ||
      (c.title !== undefined && (typeof c.title !== 'string' || !c.title.trim()))
    )
      throw Error('Invalid column')
    known.add(c.id)
  }
  const colors = new Map<string, TagColor>()
  for (const [name, color] of Object.entries(meta['tag-colors'] ?? {})) {
    const match = tagColor(color)
    if (!match) throw Error('Invalid board')
    colors.set(name.toLowerCase(), match)
  }
  const order = strings(meta['card-order'])
  return { columns: [unplaced, ...meta.columns] as Column[], colors, order }
}
export function boardMarkdown(
  columns: Column[],
  raw?: string,
  colors = new Map<string, TagColor>(),
  order: string[] = [],
) {
  return markdown(
    raw,
    {
      type: 'task-board',
      'tag-colors': colors.size ? Object.fromEntries(colors) : undefined,
      'card-order': order.length ? order : undefined,
      columns: columns.filter((x) => x.id !== unplaced.id),
    },
    raw ? parts(raw).body : '',
  )
}
// New files precede the saved order until the first time they are moved.
// Keep the order in the board so rearranging cards never rewrites their neighbors.
export function orderedCards<T extends { name: string }>(items: T[], order: string[]) {
  const ranks = new Map(order.map((name, i) => [name, i]))
  return items
    .slice()
    .sort(
      (a, b) =>
        (ranks.get(a.name) ?? -1) - (ranks.get(b.name) ?? -1) ||
        b.name.localeCompare(a.name, undefined, { numeric: true }),
    )
}
export function cardOrder(items: Task[], name: string, to: string, before?: string) {
  const others = items.filter((t) => t.name !== name)
  const i = before
    ? others.findIndex((t) => t.name === before && t.state === to)
    : others.findLastIndex((t) => t.state === to) + 1
  if (i < 0) return
  const order = others.map((t) => t.name)
  order.splice(i, 0, name)
  return order
}
export function uniqueLabels(values: string[]) {
  const seen = new Set<string>()
  return values
    .map((x) => x.trim())
    .filter((x) => {
      const key = x.toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
function run(v: Run) {
  if (
    !v ||
    !clients.includes(v.client) ||
    typeof v.id !== 'string' ||
    typeof v.title !== 'string' ||
    (v.key !== undefined && (typeof v.key !== 'string' || !/^\w[\w-]{0,99}$/.test(v.key))) ||
    !Number.isFinite(v.at)
  )
    throw Error('Invalid run')
  return reference(v)
}
// Only a top-level checklist followed by steps starts the task's separate list.
// A fenced example can contain the same Markdown.
function checklistStart(lines: string[]) {
  let fence = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (fence) {
      const close = /^ {0,3}(`+|~+)\s*$/.exec(line)
      if (close?.[1].startsWith(fence)) fence = ''
      continue
    }
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (opening) fence = opening[1]
    if (!/^## Checklist\s*$/.test(line)) continue
    let next = i + 1
    while (next < lines.length && !lines[next].trim()) next++
    if (/^- \[[ xX]\] .+/.test(lines[next] ?? '')) return i
  }
  return -1
}
const prop = (key: string) => 'x-fledgent-' + key
export function readTask({ name, text }: WorkFile): Task {
  const { meta, body } = parts(text)
  if (meta.type !== 'task' || typeof meta.title !== 'string' || !meta.title.trim())
    throw Error('Invalid title')
  const t = blank(name),
    value = (k: string) => meta[prop(k)]
  const tags = uniqueLabels(strings(meta.tags))
  const lines = body.split('\n'),
    start = checklistStart(lines)
  let end = start + 1
  if (start >= 0) {
    for (; end < lines.length; end++) {
      if (!lines[end].trim()) continue
      const match = /^- \[([ xX])\] (.+)$/.exec(lines[end])
      if (!match) break
      // Keep the link on the line so it survives reordering and duplicate labels.
      const link = /^(.*) <!-- fledgent:session ([\w-]+:(?:run:)?[\w.%~!*'()-]+) -->\s*$/.exec(match[2])
      const ok = match[1] !== ' '
      t.checks.push(link ? { text: link[1], ok, session: link[2] } : { text: match[2], ok })
    }
  }
  const state = value('status') || unplaced.id
  const priority = priorities.find((p) => p.toLowerCase() === (value('priority') ?? 'medium'))
  const owner = value('assignees') ?? value('owner')
  const owners = uniqueLabels(typeof owner === 'string' ? [owner] : strings(owner)).filter(
    (x) => x !== 'Unassigned',
  )
  const needs = strings(value('needs')),
    related = strings(value('related'))
  const parent = value('parent')
  const validReference = (s: unknown) => typeof s === 'string' && /^t-\d{1,12}\.md$/.test(s)
  if (
    (parent != null && (!validReference(parent) || parent === name)) ||
    !needs.every(validReference) ||
    !related.every(validReference)
  )
    throw Error('Invalid reference')
  if (typeof state !== 'string' || !state.trim() || !priority) throw Error('Invalid properties')
  return {
    ...t,
    raw: text,
    state,
    priority,
    owners,
    tags,
    title: meta.title,
    description: start < 0 ? body : lines.slice(0, start).join('\n').trim(),
    suffix: start < 0 ? '' : lines.slice(end).join('\n').trim(),
    parent: parent ?? undefined,
    needs,
    related,
    runs: (value('run-details') ?? []).map(run),
  }
}
export function taskMarkdown(t: Task) {
  const old = t.raw ? parts(t.raw).meta : {}
  const tags = uniqueLabels(t.tags),
    owners = uniqueLabels(t.owners)
  const meta: Record<string, unknown> = {
    type: 'task',
    title: t.title,
    tags: tags.length ? tags : undefined,
  }
  const set = (k: string, v: unknown) => (meta[prop(k)] = v)
  set('status', t.state === unplaced.id ? undefined : t.state)
  set('priority', t.priority.toLowerCase())
  set('parent', t.parent)
  set('owner', owners.length === 1 ? owners[0] : undefined)
  set('assignees', owners.length > 1 ? owners : undefined)
  for (const k of ['needs', 'related'] as const) set(k, t[k].length ? t[k] : undefined)
  if (t.runs.length || old[prop('run-details')]) {
    set('sessions', [...new Set(t.runs.map((r) => r.client + ':' + (r.key || r.id)))])
    set('runs', t.runs.map(ref))
    set('run-details', t.runs.map(reference))
  }
  const list = t.checks.length
    ? [
        '## Checklist',
        '',
        ...t.checks.map((c) => {
          const link = c.session ? ' <!-- fledgent:session ' + c.session + ' -->' : ''
          return '- [' + (c.ok ? 'x' : ' ') + '] ' + c.text + link
        }),
      ].join('\n')
    : ''
  return markdown(t.raw, meta, [t.description, list, t.suffix].filter(Boolean).join('\n\n'))
}
export function readNote({ name, text }: WorkFile): Handoff {
  const { meta: m, body } = parts(text)
  const source = run({
    id: m.source,
    key: m.session,
    client: m.client,
    title: m.session_name,
    at: m.started,
  })
  if (stable(source) !== name || !Number.isFinite(m.sequence) || !Number.isFinite(Date.parse(m.saved)))
    throw Error('Invalid handoff')
  return {
    name,
    raw: text,
    run: source,
    body,
    sequence: m.sequence,
    saved: Date.parse(m.saved),
    tasks: strings(m.tasks),
    excluded: strings(m.excluded_tasks),
    linked: strings(m.linked_runs),
    used: strings(m.used_in_runs),
  }
}
export function noteMarkdown(h: Handoff) {
  return markdown(
    h.raw,
    {
      type: 'handoff',
      title: h.run.title,
      session_name: h.run.title,
      client: h.run.client,
      session: h.run.key,
      source: h.run.id,
      started: h.run.at,
      sequence: h.sequence,
      saved: new Date(h.saved).toISOString(),
      tasks: h.tasks,
      excluded_tasks: h.excluded?.length ? h.excluded : undefined,
      linked_runs: h.linked,
      used_in_runs: h.used,
    },
    h.body,
  )
}
export function belongsToTask(h: Handoff, task: Task, path: string) {
  return (
    h.tasks.includes(path) ||
    (h.sequence > 0 &&
      !h.excluded?.includes(path) &&
      task.runs.some((r) => (r.key ? stable(r) === h.name : sameRun(r, h.run))))
  )
}
export function toggleTask(h: Handoff, task: Task, path: string): Handoff {
  const remove = belongsToTask(h, task, path)
  const tasks = h.tasks.filter((p) => p !== path)
  const excluded = (h.excluded ?? []).filter((p) => p !== path)
  if (!remove) tasks.push(path)
  else if (task.runs.some((r) => sameSession(r, h.run))) excluded.push(path)
  return { ...h, tasks, excluded }
}
// Only visible speech and explicit, readable summaries. Never include tool payloads or reasoning.
const clean = (s: string) =>
  s
    .replace(
      /(?:bearer\s+|(?:api[_ -]?key|token|password|secret)\s*[:=]\s*|\bsk-)[^\s,;]+/gi,
      '[redacted]',
    )
    .trim()
export function replaceSummary(note: Handoff, r: Run, rows: ViewRow[], saved: number) {
  if (!sameSession(note.run, r) || stable(r) !== note.name) return
  const next = summary(rows)
  if (!next || next.sequence <= note.sequence) return
  return { ...note, ...next, run: reference(r), saved }
}
// A compact is a read-only source for a handoff until an action needs a file.
export function compactNote(r: Run, row: ViewRow): Handoff | undefined {
  const name = stable(r)
  const next = summary([row])
  if (!name || !next) return
  return {
    name,
    run: reference(r),
    ...next,
    saved: row.at || r.at,
    tasks: [],
    linked: [],
    used: [],
  }
}
export function summary(rows: ViewRow[]) {
  let newest: { body: string; sequence: number } | undefined
  for (const row of rows)
    if (row.kind === 'compact' && row.summary?.trim() && (!newest || row.place >= newest.sequence))
      newest = { body: clean(row.summary), sequence: row.place + 1 }
  return newest
}
export function draft(rows: ViewRow[]) {
  const latest = summary(rows)
  const text = rows
    .flatMap((r) =>
      (r.kind === 'ask' || r.kind === 'say') && r.place >= (latest?.sequence ?? 0)
        ? [(r.kind === 'ask' ? 'Request' : 'Response') + '\n' + clean(r.text).slice(-1600)]
        : [],
    )
    .slice(-4)
  return [latest?.body, ...text].filter(Boolean).join('\n\n')
}
