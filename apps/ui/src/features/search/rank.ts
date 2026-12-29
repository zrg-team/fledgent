import { fold } from '@fledgent/contracts'

/** What a search can lead to. The order is the one without a word to look for. */
export const groups = ['sessions', 'agents', 'do', 'go', 'here', 'theme', 'memory', 'keep'] as const
export type Group = (typeof groups)[number]
export type Known = { group: Group; text: string; note?: string }

/** How well something fits. A name counts more than what stands beside it, and its start the most. */
export function rate({ text, note = '' }: Known, words: string[]) {
  const name = fold(text),
    more = fold(note)
  let sum = 0
  for (const word of words) {
    const at = name.indexOf(word)
    if (at === 0) sum += 5
    else if (at > 0) sum += /[\p{L}\p{N}]/u.test(name[at - 1]!) ? 2 : 4
    else if (more.includes(word)) sum += 1
    else return 0
  }
  return sum
}

/** The best ones, group by group. The group with the best one comes first. */
export function rank<T extends Known>(all: T[], words: string[], most: number): T[] {
  const rated = all.map((x) => ({ x, n: rate(x, words) })).filter(({ n }) => n > 0)
  const best = new Map<Group, number>()
  for (const { x, n } of rated) best.set(x.group, Math.max(best.get(x.group) ?? 0, n))
  const place = (g: Group) => groups.indexOf(g)
  return rated
    .sort(
      (a, b) =>
        best.get(b.x.group)! - best.get(a.x.group)! || place(a.x.group) - place(b.x.group) || b.n - a.n,
    )
    .slice(0, most)
    .map(({ x }) => x)
}
