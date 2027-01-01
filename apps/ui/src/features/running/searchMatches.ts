import { wordsOf, marksIn, type Hit, type Marks } from '@fledgent/contracts'
import type { Session } from './model'
import type { SearchNode } from './searchNodes'
import { taskPort } from './nodes'
import { isOwnRun } from './ownRuns'

// These are the field names in engines/find/src/running.rs. A drive or a URL also has a colon.
const nameFields = [
  'app',
  'branch',
  'commit',
  'build',
  'client',
  'container',
  'file',
  'folder',
  'mcp',
  'member',
  'program',
  'project',
  'service',
  'session',
  'task',
  'tree',
] as const
const labels = [...nameFields, 'command', 'kind', 'model', 'path', 'pid', 'port', 'state'] as const
type Field = (typeof labels)[number]
const field = new RegExp('^(' + labels.join('|') + '):', 'i')
const conversation = /^(message|tools):/i

export function searchPlan(query: string) {
  const filters: string[] = [],
    terms: string[] = []
  let tools = false,
    only = false
  for (const word of query.split(/\s+/)) {
    if (field.test(word)) filters.push(word)
    else {
      if (conversation.test(word)) {
        only = true
        tools ||= /^tools:/i.test(word)
      }
      const text = word.replace(conversation, '')
      if (text) terms.push(text)
    }
  }
  return { filters: filters.join(' '), text: terms.join(' '), tools, only }
}

export type Target = Pick<SearchNode, 'id' | 'session' | 'task'>
export type Source = Target & {
  client: Session['client']
  key: string
  since: number
  revision?: string
}
export type Result = Target & { message?: { hits: Hit[]; text: string; count: number } }

/** A run keeps all its questions in a single log. Client sub-agents have their own logs. */
export function sourcesOf(sessions: Session[], allowed?: Set<string>) {
  const all: Source[] = []
  for (const s of sessions) {
    if (s.ended) continue
    const key = s.key || (isOwnRun(s) ? s.id : null)
    if (!key) continue
    const source = { client: s.client, key, session: s.id, since: s.since }
    // Work is read from the log every few seconds. A reply can arrive without a state change.
    if (!allowed || allowed.has(s.id)) {
      const revision = s.work ? [s.work.turns, s.work.out].join('/') : s.steps[0]?.at?.toString()
      all.push({ ...source, id: s.id, ...(revision && { revision }) })
    }
    for (const task of s.tasks) {
      if (task.ended || task.kind !== 'agent') continue
      const id = taskPort(s.id, task.id)
      if (!allowed || allowed.has(id)) {
        const revision = task.steps[0]?.at?.toString()
        all.push({ ...source, id, task: task.id, ...(revision && { revision }) })
      }
    }
  }
  return all
}

/** A filter on the app, client or checkout can qualify all conversations beneath it. */
export function scopeOf(nodes: SearchNode[], indices: number[]) {
  const matched = new Set(indices)
  return nodes.flatMap(({ id, parents }, i) =>
    matched.has(i) || parents?.some((p) => matched.has(p)) ? [id] : [],
  )
}

/** Conversation text is hidden on the map. Show those matches before the visible
 * app and file labels, preserving the order within each group and one hit per box. */
export function combine(map: Target[], messages: Result[]): Result[] {
  if (!messages.length) return map
  const byId = new Map(messages.map((x) => [x.id, x]))
  for (const node of map) if (!byId.has(node.id)) byId.set(node.id, node)
  return [...byId.values()]
}

/** Rust can rank a misspelled name even when there is no literal excerpt. Ask its name
 * matcher about that one node only, using the same searchable names as the map. */
export function similarNames(node: SearchNode, query: string) {
  const first = wordsOf(query)[0] ?? ''
  const key = field.exec(first)?.[1]
  const text = first.replace(field, '')
  const names: { field: Field; text: string }[] = []
  for (const name of nameFields) {
    if (key && key !== name) continue
    const value = node.fields[name]
    if (!value) continue
    for (const line of value.split('\n')) {
      if (names.length === 5000) return { text, names }
      names.push({ field: name, text: line })
    }
  }
  return { text, names }
}

/** Build small, marked excerpts for the selected node only. Rust decides which nodes qualify. */
export function explain(nodes: SearchNode[], id: string, query: string) {
  const node = nodes.find((n) => n.id === id)
  if (!node) return []
  const rows: { field: Field; text: string; marks: Marks }[] = []
  const left = new Set(wordsOf(query).filter((w) => !conversation.test(w)))
  for (const current of [node, ...(node.parents ?? []).map((i) => nodes[i])]) {
    for (const name of labels) {
      if (!left.size || rows.length >= 3) return rows
      const value = current.fields[name]
      if (!value) continue
      const terms = [...left].filter((word) => {
        const key = field.exec(word)?.[1]
        return !key || key === name || (key === 'path' && name === 'file')
      })
      if (!terms.length) continue
      for (const line of value.split('\n')) {
        const text = line.replaceAll('\\', '/')
        const places: Marks = []
        for (const term of terms) {
          if (!left.has(term)) continue
          const word = term.replace(field, '').replaceAll('\\', '/')
          if (!word) continue
          const matches = marksIn(text, [word]).filter(
            ([a, b]) =>
              !/^\d+$/.test(word) || (!/\d/.test(text[a - 1] ?? '') && !/\d/.test(text[b] ?? '')),
          )
          if (!matches.length) continue
          places.push(...matches)
          left.delete(term)
        }
        if (!places.length) continue
        const at = places[0][0]
        const from = Math.max(0, at - 28)
        const to = Math.min(line.length, from + 160)
        const excerpt = (from ? '…' : '') + line.slice(from, to) + (line.length > to ? '…' : '')
        const offset = from - (from ? 1 : 0)
        const marks: Marks = places
          .filter(([a, b]) => a >= from && b <= to)
          .map(([a, b]) => [a - offset, b - offset])
        rows.push({ field: name, text: excerpt, marks })
        if (rows.length >= 3 || terms.every((term) => !left.has(term))) break
      }
    }
  }
  return rows
}
