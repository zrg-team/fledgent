import type { Marks } from '@fledgent/contracts'
import { rateName } from '../../lib/namesWith'

/** So many of each are shown at first. */
const few = {
  ...{ sessions: 5, agents: 5, files: 7, do: 3, go: 4, here: 4, knows: 5, theme: 3 },
  ...{ earlier: 4, memory: 4, text: 6, said: 4, keep: 1, wide: 1 },
}
export type Group = keyof typeof few

/** From here on, a hit is what was meant. */
const sure = 0.8
/** Whoever has found something does not look for something that is written differently. */
export function settle<T extends { score: number; loose?: boolean }>(all: T[]): T[] {
  return all.some((x) => !x.loose && x.score >= sure) ? all.filter((x) => !x.loose) : all
}

type Hit = {
  group: Group
  score: number
  loose?: boolean
  text: string
  part?: string
  note?: string
  noteMarks?: Marks
  also?: string
}

/** A short form can score well even when its letters are far apart. Prefer hits that contain each
 * word as typed. For sources without a score, use the same comparison as the sample search. */
export function rank<T extends Hit>(all: T[], words: string[]): T[] {
  const pathWords = words.map((w) => w.replaceAll('\\', '/'))
  const rated = all.map((row) => {
    const { group, text, part, note, noteMarks, also } = row
    // Project labels and dates are just context. Only a searched note can contribute a match.
    const beside = noteMarks?.length ? [part, note].join(' ') : part
    const literal =
      group === 'files'
        ? rateName({ text: part ? part + '/' + text : text }, pathWords)
        : rateName({ text, note: beside, also }, words)
    return { row, direct: !row.loose && literal > 0, score: row.score || literal }
  })
  rated.sort((a, b) => Number(b.direct) - Number(a.direct) || b.score - a.score)
  return rated.map((x) => x.row)
}

/** Groups appear in the order of their first (best) hit. An open group shows all its rows. */
export function shorten<T extends { group: Group }>(all: T[], opened: ReadonlySet<Group>) {
  const parts = new Map<Group, T[]>()
  for (const x of all) {
    if (!parts.has(x.group)) parts.set(x.group, [])
    parts.get(x.group)!.push(x)
  }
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
