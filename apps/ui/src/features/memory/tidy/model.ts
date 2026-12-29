import {
  clients,
  type MemoryTidy,
  type TidyChange,
  type TidyKind,
  type TidyPlace,
} from '@fledgent/contracts'
import { Combine, Files, ListPlus, PencilLine, Scale, Unlink, type LucideIcon } from 'lucide-react'

export const tidyIcons: Record<TidyKind, LucideIcon> = {
  merge: Combine,
  update: PencilLine,
  conflict: Scale,
  list: ListPlus,
  line: Unlink,
  twice: Files,
}

/** What the user should know about a suggestion before anything else. */
export function sureOf(c: TidyChange) {
  if (c.kind === 'conflict') return 'yours'
  if (c.safe) return 'safe'
  if ([...c.gone, ...c.added].some((f) => f.doubt)) return 'doubtful'
  return c.checked ? 'unsure' : 'unchecked'
}

export const countOf = (tidy: MemoryTidy | undefined) =>
  tidy?.places.reduce((sum, p) => sum + p.changes.length, 0) ?? 0

/** What a look at these takes. For all places, only those with something new are looked at. */
export function effortOf(places: readonly TidyPlace[], all: boolean) {
  const own = places.filter((p) => p.notes > 0),
    open = all ? own.filter((p) => p.fresh > 0) : own
  const sum = (of: (p: TidyPlace) => number) => open.reduce((n, p) => n + of(p), 0)
  return {
    /** Places in which something can be compared at all. */
    own: own.length,
    places: open.length,
    notes: sum((p) => (all ? p.fresh : p.notes)),
    fresh: own.reduce((n, p) => n + p.fresh, 0),
    questions: sum((p) => p.questions),
    tokens: about(sum((p) => p.tokens)),
    /** What a client keeps in order itself, so that nobody compares it. */
    theirs: clients
      .map((client) => ({ client, count: places.reduce((n, p) => n + (p.theirs[client] ?? 0), 0) }))
      .filter((x) => x.count > 0),
    clients: clients.filter((c) => open.some((p) => p.clients.includes(c))),
    /** The last look at any of them. 0 is never. */
    at: Math.max(0, ...own.map((p) => p.at)),
  }
}
export type Effort = ReturnType<typeof effortOf>

/** An estimate has no more than two digits that mean something. */
function about(n: number) {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n || 1)) - 1)
  return Math.round(n / unit) * unit
}
