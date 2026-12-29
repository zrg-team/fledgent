import type { Marks } from '@fledgent/contracts'

/** What a search can lead to. Between equal ones, the first of these comes first. */
export const groups = [
  'sessions',
  'agents',
  'files',
  'do',
  'go',
  'here',
  'knows',
  'theme',
  // These need a moment longer. They come below, one after the other, so that nothing moves.
  'text',
  'earlier',
  'memory',
  'said',
  'keep',
  'wide',
] as const
export type Group = (typeof groups)[number]

/** So many of each are shown at first. */
const few: Record<Group, number> = {
  ...{ sessions: 5, agents: 5, files: 7, do: 3, go: 4, here: 4, knows: 5, theme: 3 },
  ...{ earlier: 4, memory: 4, text: 6, said: 4, keep: 1, wide: 1 },
}

/** From here on, a hit is what was meant. */
const sure = 0.8
/** Whoever has found something does not look for something that is written differently. */
export function settle<T extends { score: number; loose?: boolean }>(all: T[]): T[] {
  return all.some((x) => !x.loose && x.score >= sure) ? all.filter((x) => !x.loose) : all
}
/** Puts the group with the best hit first, and in each group the best hit. */
export function rank<T extends { group: Group; score: number }>(all: T[]): T[] {
  const best = new Map<Group, number>()
  for (const { group, score } of all) best.set(group, Math.max(best.get(group) ?? 0, score))
  const place = (g: Group) => groups.indexOf(g)
  return all.toSorted(
    (a, b) =>
      best.get(b.group)! - best.get(a.group)! || place(a.group) - place(b.group) || b.score - a.score,
  )
}

/** Group by group, the first ones of each, and whether it has more. An open group shows all. */
export function shorten<T extends { group: Group }>(all: T[], opened: ReadonlySet<Group>) {
  const parts = new Map<Group, T[]>()
  for (const x of all) parts.set(x.group, [...(parts.get(x.group) ?? []), x])
  return [...parts].map(([group, rows]) => {
    const most = opened.has(group) ? rows.length : few[group]
    // One row that says there is one more would take the place of that one.
    const more = rows.length > most + 1
    return { group, rows: more ? rows.slice(0, most) : rows, more }
  })
}

/** The marks of a text that are in one piece of it, counted from the start of that piece. */
export const within = (marks: Marks, from: number, to = Infinity): Marks =>
  marks.flatMap(([a, b]): Marks => {
    const [x, y] = [Math.max(a, from), Math.min(b, to)]
    return x < y ? [[x - from, y - from]] : []
  })
