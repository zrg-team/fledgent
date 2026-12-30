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

export const states = ['To do', 'In progress', 'Done'] as const
export const stateKeys = ['todo', 'in-progress', 'done']
export const priorities = ['Low', 'Medium', 'High']
export const people = ['Unassigned', 'You', ...clients]
export type Run = { id: string; key?: string; client: Client; title: string; at: number }
export type Source = Run & {
  terminal?: AgentTerminal
  stored?: StoredSession
  outside?: ElsewhereSession
}
export type Task = {
  name: string
  title: string
  description: string
  state: number
  priority: string
  owner: string
  tag: string
  checks: { text: string; ok: boolean }[]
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
  linked: string[]
  used: string[]
  raw?: string
}
export const taskId = (name: string) => Number(name.slice(2, -3))
export const filename = (id: number) => 't-' + String(id).padStart(3, '0') + '.md'
export const blank = (name: string, state = 0): Task => ({
  name,
  title: '',
  description: '',
  state,
  priority: 'Medium',
  owner: 'Unassigned',
  tag: '',
  checks: [],
  needs: [],
  related: [],
  runs: [],
  suffix: '',
})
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
export function blocked(t: Task, tasks: Task[]) {
  return t.needs.filter((name) => tasks.find((x) => x.name === name)?.state !== 2)
}
export function cycles(tasks: Task[], from: string, to: string, seen = new Set<string>()): boolean {
  if (from === to) return true
  if (seen.has(to)) return false
  seen.add(to)
  return !!tasks.find((t) => t.name === to)?.needs.some((n) => cycles(tasks, from, n, seen))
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
  const tag = strings(meta.tags)[0] ?? ''
  const lines = body.split('\n'),
    start = checklistStart(lines)
  let end = start + 1
  if (start >= 0) {
    for (; end < lines.length; end++) {
      if (!lines[end].trim()) continue
      const match = /^- \[([ xX])\] (.+)$/.exec(lines[end])
      if (!match) break
      t.checks.push({ text: match[2], ok: match[1] !== ' ' })
    }
  }
  const state = stateKeys.indexOf(value('status') ?? 'todo')
  const priority = priorities.find((p) => p.toLowerCase() === (value('priority') ?? 'medium'))
  const owner = value('owner') ?? 'Unassigned'
  const needs = strings(value('needs')),
    related = strings(value('related'))
  if ([...needs, ...related].some((s) => !/^t-\d{1,12}\.md$/.test(s))) throw Error('Invalid reference')
  if (state < 0 || !priority || typeof owner !== 'string') throw Error('Invalid properties')
  return {
    ...t,
    raw: text,
    state,
    priority,
    owner,
    tag,
    title: meta.title,
    description: start < 0 ? body : lines.slice(0, start).join('\n').trim(),
    suffix: start < 0 ? '' : lines.slice(end).join('\n').trim(),
    needs,
    related,
    runs: (value('run-details') ?? []).map(run),
  }
}
export function taskMarkdown(t: Task) {
  const old = t.raw ? parts(t.raw).meta : {}
  const tags = [t.tag, ...strings(old.tags).slice(1)].filter(Boolean)
  const meta: Record<string, unknown> = {
    type: 'task',
    title: t.title,
    tags: tags.length ? tags : undefined,
  }
  const set = (k: string, v: unknown) => (meta[prop(k)] = v)
  set('status', stateKeys[t.state])
  set('priority', t.priority.toLowerCase())
  set('owner', t.owner === 'Unassigned' ? undefined : t.owner)
  for (const k of ['needs', 'related'] as const) set(k, t[k].length ? t[k] : undefined)
  if (t.runs.length || old[prop('run-details')]) {
    set('sessions', [...new Set(t.runs.map((r) => r.client + ':' + (r.key || r.id)))])
    set('runs', t.runs.map(ref))
    set('run-details', t.runs.map(reference))
  }
  const list = t.checks.length
    ? ['## Checklist', '', ...t.checks.map((c) => '- [' + (c.ok ? 'x' : ' ') + '] ' + c.text)].join('\n')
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
      linked_runs: h.linked,
      used_in_runs: h.used,
    },
    h.body,
  )
}
// Only visible speech and explicit, readable summaries. Never include tool payloads or reasoning.
const clean = (s: string) =>
  s
    .replace(
      /(?:bearer\s+|(?:api[_ -]?key|token|password|secret)\s*[:=]\s*|sk-)[^\s,;]+/gi,
      '[redacted]',
    )
    .trim()
export function replaceSummary(note: Handoff, r: Run, rows: ViewRow[], saved: number) {
  if (!sameSession(note.run, r) || stable(r) !== note.name) return
  const next = summary(rows)
  if (!next || next.sequence <= note.sequence) return
  return { ...note, ...next, run: reference(r), saved }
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
