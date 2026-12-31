import {
  clients,
  type MemoryTidy,
  type TidyChange,
  type TidyDone,
  type TidyKind,
  type TidyPlace,
} from '@fledgent/contracts'
import {
  Combine,
  Files,
  ListPlus,
  PencilLine,
  Scale,
  TextSearch,
  Unlink,
  type LucideIcon,
} from 'lucide-react'

export const tidyIcons: Record<TidyKind, LucideIcon> = {
  merge: Combine,
  update: PencilLine,
  conflict: Scale,
  list: ListPlus,
  line: Unlink,
  twice: Files,
  words: TextSearch,
}

/** What the user should know about a suggestion before anything else. */
export function sureOf(c: TidyChange) {
  if (c.kind === 'conflict') return 'yours'
  if (c.safe) return 'safe'
  if ([...c.gone, ...c.added].some((f) => f.doubt)) return 'doubtful'
  return c.checked ? 'unsure' : 'unchecked'
}

/** Whether the memories of a place get better by themselves. */
export const isAuto = ({ auto, except }: Pick<MemoryTidy, 'auto' | 'except'>, place: string) =>
  auto !== except.includes(place)

/**
 * What the user has to decide, what is made by itself soon, and what stays as it is. Where nothing
 * happens by itself, the user decides everything.
 */
export function sortOut(changes: TidyChange[], auto: boolean) {
  const of = (fate: TidyChange['fate']) => (auto ? changes.filter((c) => c.fate === fate) : [])
  return { waits: auto ? of('ask') : changes, soon: of('make'), stays: of('leave') }
}
/** What waits for the user in these places. */
export const waitsIn = (tidy: MemoryTidy | undefined) =>
  tidy?.places.flatMap((p) => sortOut(p.changes, isAuto(tidy, p.id)).waits) ?? []

/** What was made, the last one first. */
export const doneIn = (places: readonly TidyPlace[]) =>
  places
    .flatMap((p) => p.done.map((d) => ({ ...d, place: p.id })))
    .sort((a, b) => b.at - a.at || b.token.localeCompare(a.token))
export type Made = TidyDone & { place: string }
/** How many memories Fledgent has improved by itself. */
export const improvedIn = (tidy: MemoryTidy | undefined) =>
  tidy ? doneIn(tidy.places).reduce((n, d) => n + (d.auto ? (d.count ?? 1) : 0), 0) : 0

/**
 * What has to be taken back for the version before `d`: everything that has changed the same memory
 * since, and then `d` itself. The list is in the order in which it was made.
 */
export const tokensTo = (d: Made, all: readonly Made[]) =>
  all
    .filter((x) => x === d || (d.id !== null && x.id === d.id && x.place === d.place && x.at > d.at))
    .map((x) => x.token)
    .reverse()

/** What a look at these takes. For all places, only those with something new are looked at. */
export function effortOf(places: readonly TidyPlace[], all: boolean) {
  const own = places.filter((p) => p.notes > 0),
    open = all ? own.filter((p) => p.fresh + p.missed > 0) : own
  const sum = (of: (p: TidyPlace) => number) => open.reduce((n, p) => n + of(p), 0),
    words = (of: keyof TidyPlace['words']) => places.reduce((n, p) => n + p.words[of], 0)
  return {
    /** Places in which something can be compared at all. */
    own: own.length,
    places: open.length,
    notes: sum((p) => (all ? p.fresh + p.missed : p.notes)),
    fresh: own.reduce((n, p) => n + p.fresh, 0),
    /** What the last look has left out, because it got no answer about it. */
    missed: own.reduce((n, p) => n + p.missed, 0),
    /** The same client also finds search words, for those without any. */
    questions: sum((p) => p.questions) + words('questions'),
    tokens: about(sum((p) => p.tokens) + words('tokens')),
    words: { notes: words('notes'), questions: words('questions'), tokens: words('tokens') },
    /** What a client keeps in order itself, so that nobody compares it. */
    theirs: clients
      .map((client) => ({ client, count: places.reduce((n, p) => n + (p.theirs[client] ?? 0), 0) }))
      .filter((x) => x.count > 0),
    clients: clients.filter((c) =>
      places.some((p) => (open.includes(p) || p.words.notes > 0) && p.clients.includes(c)),
    ),
    /** The last look at any of them. 0 is never. */
    at: Math.max(0, ...own.map((p) => p.at)),
  }
}
export type Effort = ReturnType<typeof effortOf>

/** An estimate has no more than two digits that mean something. */
export function about(n: number) {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n || 1)) - 1)
  return Math.round(n / unit) * unit
}
