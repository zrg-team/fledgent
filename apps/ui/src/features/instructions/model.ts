import type {
  Client,
  GuideDecisions,
  GuideFile,
  Guides,
  Mismatch,
  SyncRule,
  SyncSide,
  View,
} from '@fledgent/contracts'
import { projectClients } from '../../lib/agent'

export type Decision = GuideDecisions['picks'][number]
export const empty = (): GuideDecisions => ({ picks: [], separate: [], reopen: [] })
export const pick = (g: Mismatch, s: SyncSide): Decision => ({ gap: g.id, side: s.key })
export const join = (...parts: string[]) => parts.filter(Boolean).join('\n\n')
export const filesFor = (files: GuideFile[], c: Client) => files.filter((f) => f.clients.includes(c))
export const nativeSide = (g: Mismatch, c: Client) => g.sides.find((s) => s.clients.includes(c))
export function resolve(g: Mismatch, rule: SyncRule, automatic = false) {
  if (!g.how || g.state === 'unread') return
  if (g.safe) return g.sides[g.likely?.side ?? 0]
  if (!g.choice) return
  const i = g.by?.[rule]
  if (i === undefined) return
  const side = g.sides[i]
  if (!side) return
  if (
    automatic &&
    !side.clients.some((c) => c === rule) &&
    g.sides.some(
      (s) =>
        s !== side &&
        (rule !== 'most' || s.clients.length === side.clients.length) &&
        Math.abs((s.at ?? 0) - (side.at ?? 0)) < 10000,
    )
  )
    return
  return side
}

export function bookOf(a: View, data: Guides) {
  const own = projectClients(a),
    here = (c: Client) => own.includes(c)
  const files = data.files.filter((f) => f.kind !== 'memory' && f.clients.some(here))
  const sync = a.sync
  const scheduled = new Set(data.book?.scheduled?.map((s) => s.id))
  const solved = new Map(
    [...(data.book?.scheduled ?? []), ...(sync?.solved ?? [])].map((s) => [s.id, s.side]),
  )
  const rule = sync?.rule
  const gaps = (data.book?.gaps ?? []).flatMap((g) => {
    if (g.area !== 'instructions' || g.state === 'copies') return []
    const sides = g.sides
      .map((s) => ({ ...s, clients: s.clients.filter(here) }))
      .filter((s) => s.clients.length)
    const without = g.without.filter(here)
    if (g.state === 'unread' ? !without.length : sides.length < 2 && (!sides.length || !without.length))
      return []
    const status: Mismatch['status'] = sync?.left?.includes(g.id)
      ? 'left'
      : solved.has(g.id)
        ? 'solved'
        : 'open'
    return [{ ...g, sides, without, status }]
  })
  const chosen = (g: Mismatch) => g.sides.find((s) => s.key === solved.get(g.id))
  const shared = gaps.filter((g) => g.status === 'solved' && chosen(g))
  const apart = (g: Mismatch) =>
    g.status === 'left' || (g.status === 'open' && !!rule && g.fate === 'leave')
  const separate = gaps.filter(apart)
  const waiting = gaps.filter((g) => g.status === 'open' && !apart(g))
  const policy = a.policy.instructions ?? ''
  const authored = new Set(policy.split(/\n{2,}/))
  const linked = shared.flatMap((g) => {
    const text = chosen(g)?.text?.trim()
    return text && !authored.has(text) ? [{ id: g.id, text }] : []
  })
  const content = join(policy, ...new Set(linked.map((x) => x.text)))
  const common = data.book?.common ?? []
  const lines = new Set(content.split('\n'))
  const inherited = common.filter((s) => !lines.has(s))
  const unified = join(content, ...inherited)
  const additions = (c: Client) =>
    data.book?.additions[c] ??
    join(
      ...shared.flatMap((g) => {
        const side = chosen(g)
        return !side || side.clients.includes(c) || !side.text ? [] : [side.text]
      }),
    )
  return {
    own,
    files,
    gaps,
    shared,
    scheduled,
    waiting,
    separate,
    chosen,
    policy,
    linked,
    content,
    common: inherited,
    unified,
    additions,
    history: data.book?.history ?? [],
  }
}
export type Book = ReturnType<typeof bookOf>

// A linked paragraph is supplied by sync. Never silently copy it into the user's policy.
// Removing it leaves its source alone and records a manual exception.
export function splitDocument(book: Book, next: string) {
  const parts = next.split(/(\n{2,})/),
    omitted = new Set<number>()
  const separate: string[] = []
  for (const item of book.linked) {
    const paragraphs = item.text.split(/(\n{2,})/)
    const index = parts.findIndex(
      (p, i) => p === paragraphs[0] && paragraphs.every((part, j) => part === parts[i + j]),
    )
    if (index < 0) separate.push(item.id)
    else for (let i = index; i <= index + paragraphs.length; i++) omitted.add(i)
  }
  const text = parts
    .filter((_, i) => !omitted.has(i))
    .join('')
    .trim()
  return { text, separate }
}
const words = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/\bscreen[ -]?(?:shot|capture|grab)s?\b/g, 'screenshot')
    .replace(/\bjpe?g\b/g, 'jpeg')
    .match(/[\p{L}\p{N}_]+/gu) ?? []
// A different format or package manager can contradict a short instruction
// even if the two sentences have little other wording in common.
const alternatives = [
  ['jpeg', 'png', 'webp', 'gif', 'avif', 'svg'],
  ['npm', 'pnpm', 'yarn', 'bun'],
  ['csv', 'json', 'yaml', 'xml', 'toml'],
]
function differentOption(first: Set<string>, second: Set<string>) {
  return alternatives.some((group) => {
    const a = group.filter((x) => first.has(x)),
      b = group.filter((x) => second.has(x))
    return a.length === 1 && b.length === 1 && a[0] !== b[0]
  })
}
export function suspect(book: Book, text: string) {
  // Surface possible conflicts in new lines only. The user decides whether a match is real.
  const existing = new Set(book.policy.split('\n').map((s) => s.trim()))
  let fence = ''
  const lines = text
    .split('\n')
    .filter((s) => {
      const marker = s.trimStart().match(/^(~~~|```)/)?.[0]
      if (marker) {
        if (!fence) fence = marker
        else if (marker === fence) fence = ''
        return false
      }
      return !fence && s.trim() && !existing.has(s.trim())
    })
    .map((s) => new Set(words(s)))
  function overlaps(source: string) {
    return source.split('\n').some((line) => {
      const tokens = new Set(words(line))
      return lines.some((set) => {
        const same = [...tokens].filter((x) => set.has(x)).length
        if (
          differentOption(tokens, set) &&
          [...tokens].some(
            (x) =>
              x.length >= 4 &&
              set.has(x) &&
              !['with', 'from', 'only', 'when', 'this', 'that'].includes(x),
          )
        )
          return true
        return (
          same >= 2 &&
          same / Math.max(tokens.size, set.size) >= 0.6 &&
          (same !== tokens.size || same !== set.size)
        )
      })
    })
  }
  return {
    conflicts: book.gaps
      .filter((g) => g.how && g.sides.some((s) => s.text && overlaps(s.text)))
      .map((g) => g.id),
    common: book.common.filter(overlaps),
  }
}
export function comparison(book: Book, from: Client, to: Client) {
  return book.gaps.filter(
    (g) => g.state !== 'unread' && !book.chosen(g) && nativeSide(g, from) !== nativeSide(g, to),
  )
}
