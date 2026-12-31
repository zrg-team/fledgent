import type { Client, LiveRun, StepRow, TerminalPage, ViewRow } from '@fledgent/contracts'
import { isQuiet } from './look'

export type Source = { client: Client; key: string; agent?: string; task?: string }
export type ResultRow = Extract<ViewRow, { kind: 'result' }>
export type Item =
  | Exclude<ViewRow, StepRow | ResultRow>
  | { kind: 'steps'; id: string; steps: StepRow[] }

/** The conversation or part of it that a search is about. */
export const nameOfSource = ({ client, key, task }: Omit<Source, 'agent'>) =>
  [client, key, ...(task ? [task] : [])].join(':')

/** The question on the page: the chosen one, or else the newest that goes on, or the last one. */
export const questionIn = ({ asked }: LiveRun, id?: string) =>
  asked.find((q) => q.id === id) ?? asked.findLast((q) => !q.ended) ?? asked.at(-1)
/** The part of a run that the page shows, for its text and for a search in it. */
export function sourceOfRun(run: LiveRun, id?: string) {
  const q = questionIn(run, id)
  return q && { client: run.client, key: run.id, task: q.id }
}

/** More rows than this are not kept. Those far away from the reader are read again when needed. */
const most = 12000

/** The part of a conversation that is here. */
export type Part = {
  rows: ViewRow[]
  /** The place where it begins, and the one where it stops. What was said first is at 0. */
  start: number
  end: number
  /** It goes on to the end, so what is new belongs to it. `to` is where the last answer stopped. */
  live: boolean
  to: number
  /** Another number means that another part has taken its place. */
  n: number
}
export const nothing: Part = { rows: [], start: 0, end: 0, live: true, to: 0, n: 0 }

const nameOf = (r: ViewRow) => r.kind + r.id

/** What a session said since the last answer. A row can come again with more in it. */
export function append(old: Part, page: TerminalPage, trim: boolean): Part {
  const more = { ...old, to: page.to, live: true }
  if (!page.rows.length) return more
  return cutStart({ ...more, rows: put(old.rows, page.rows) }, trim)
}
/** The part after the one that is here. */
export function after(old: Part, page: TerminalPage): Part {
  const live = !page.more
  return cutStart({ ...old, end: page.end, to: page.to, live, rows: put(old.rows, page.rows) }, true)
}
export function before(old: Part, page: TerminalPage): Part {
  const known = new Set(old.rows.map(nameOf))
  const rows = [...put([], page.rows).filter((r) => !known.has(nameOf(r))), ...old.rows]
  const next = { ...old, start: page.start, rows }
  let cut = most
  while (cut < rows.length && rows[cut]!.place === rows[cut - 1]!.place) cut++
  if (cut >= rows.length) return next
  return { ...next, rows: rows.slice(0, cut), end: rows[cut]!.place, live: false }
}
export const instead = (old: Part, page: TerminalPage, end: boolean): Part => ({
  ...{ rows: put([], page.rows), start: page.start, end: page.end, to: page.to },
  ...{ live: end || !page.more, n: old.n + 1 },
})
function put(old: ViewRow[], rows: ViewRow[]) {
  const all = new Map(old.map((r) => [nameOf(r), r]))
  for (const r of rows) all.set(nameOf(r), r)
  return [...all.values()]
}
function cutStart(part: Part, trim: boolean): Part {
  const { rows } = part
  let cut = rows.length - most
  if (!trim || cut <= 0) return part
  while (cut > 0 && rows[cut]!.place === rows[cut - 1]!.place) cut--
  return cut ? { ...part, rows: rows.slice(cut), start: rows[cut]!.place } : part
}

/** Steps in a row that only look something up are one line, like in the client itself. */
export function itemsOf(client: Client, rows: ViewRow[]): Item[] {
  const list: Item[] = []
  for (const r of rows) {
    if (r.kind === 'result') continue
    if (r.kind !== 'step') {
      list.push(r)
      continue
    }
    const last = list.at(-1)
    if (last?.kind === 'steps' && isQuiet(client, r) && isQuiet(client, last.steps[0]!))
      last.steps.push(r)
    else list.push({ kind: 'steps', id: r.id, steps: [r] })
  }
  return list
}
export const keyOfItem = (x: Item) => x.kind + x.id

/** How high an item will be, before it is drawn. Close is enough, see lib/rows.ts. */
export function guessOf(
  client: Client,
  x: Item,
  results: Map<string, ResultRow>,
  letters: number,
  line: number,
) {
  if (x.kind === 'compact') return 2 * line
  if (x.kind !== 'steps') return line * (1 + linesOf(x, letters))
  const [step] = x.steps
  if (isQuiet(client, step!)) return 2 * line
  const result = results.get(step!.id)
  const patch = step!.patch ?? result?.patch
  const given = patch ? Math.min(42, patch.length + 1) : Math.min(4, result?.lines ?? 0)
  return line * (2 + given)
}
/** Counted once for each row, because the whole list is guessed again and again. */
const counted = new WeakMap<object, { letters: number; lines: number }>()
function linesOf(x: { text: string }, letters: number) {
  const known = counted.get(x)
  if (known?.letters === letters) return known.lines
  let lines = 0
  for (const part of x.text.split('\n')) lines += Math.max(1, Math.ceil(part.length / letters))
  counted.set(x, { letters, lines })
  return lines
}
