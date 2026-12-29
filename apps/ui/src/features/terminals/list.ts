import {
  hasWords,
  type AgentTerminal,
  type ElsewhereSession,
  type SearchedSession,
  type StoredSession,
} from '@fledgent/contracts'
import { groups, keyOf, moodOf, nameOf, titleOf, worksOf, type Mood, type Spot } from './model'

/** How the sessions of a part of the list are doing. */
export type Counts = { all: number; waiting: number; working: number }
/** The parts of the list that are not a project. */
export type PartKind = 'project' | 'here' | 'outside' | 'earlier' | 'said'

/** One line of the list, or a session with everything that it runs. */
export type ListRow = { key: string } & (
  | {
      kind: 'part'
      /** What stays closed until the next start, see Fold.tsx. */
      id: string
      part: PartKind
      agent?: string
      open: boolean
      counts: Counts
      /** The session on the page is in this part, and cannot be seen. */
      holds: boolean
      /** The part before is closed, too, so both are lines of one list. */
      close: boolean
    }
  | { kind: 'here'; x: AgentTerminal }
  | { kind: 'outside'; x: ElsewhereSession }
  | { kind: 'earlier'; s: StoredSession }
  | { kind: 'said'; s: SearchedSession }
)

type About = {
  list: AgentTerminal[]
  outside: ElsewhereSession[]
  /** Sessions of earlier days. Absent on the page of all projects. */
  earlier?: StoredSession[]
  /** What a search has found in conversations. Absent without one. */
  said?: SearchedSession[]
  /** The names of the projects. */
  names: Map<string, { name: string }>
  closed: ReadonlySet<string>
  words: string[]
  chosen?: string
  spot?: Spot
  /** The page of one project. */
  only?: string
}

export const countsOf = (moods: Mood[]): Counts => ({
  all: moods.length,
  waiting: moods.filter((m) => m === 'waiting').length,
  working: moods.filter((m) => m === 'working').length,
})
export const outsideMood = (x: ElsewhereSession): Mood => (x.state === 'unknown' ? 'open' : x.state)

/** Everything in the list, one after the other. A search opens all parts that have something. */
export function listRows(q: About) {
  const { words, only, spot } = q
  const rows: ListRow[] = []
  const searched = words.length > 0
  const has = (...texts: (string | null | undefined)[]) => !searched || hasWords(texts.join(' '), words)
  function part(id: string, part: PartKind, counts: Counts, holds: boolean, agent?: string) {
    const open = searched || !q.closed.has(id),
      last = rows.at(-1)
    const close = !open && last?.kind === 'part' && !last.open
    rows.push({
      ...{ key: 'part:' + id, kind: 'part', id, part, agent, open, counts, close },
      holds: !open && holds,
    })
    return open
  }

  const inApp = !spot || spot.kind === 'task'
  for (const { agent, sessions } of groups(q.list)) {
    const name = q.names.get(agent)?.name
    const mine = sessions.filter((x) =>
      has(nameOf(x), x.look?.prompt, x.look?.name, x.task, x.look?.tree, name),
    )
    if (!mine.length) continue
    const holds = inApp && mine.some((x) => x.id === q.chosen)
    if (
      part(
        only ? 'own:here' : agent,
        only ? 'here' : 'project',
        countsOf(mine.map(moodOf)),
        holds,
        agent,
      )
    )
      for (const x of mine) rows.push({ key: x.id, kind: 'here', x })
  }
  const others = q.outside.filter((x) => has(titleOf(x), x.name, x.prompt, x.dir))
  if (
    others.length &&
    part(
      ...([only ? 'own:outside' : 'outside', 'outside'] as const),
      ...([countsOf(others.map(outsideMood)), spot?.kind === 'outside'] as const),
    )
  )
    for (const x of others) rows.push({ key: keyOf(x), kind: 'outside', x })
  const none = countsOf([])
  if (q.earlier && part('own:earlier', 'earlier', none, spot?.kind === 'stored'))
    for (const s of q.earlier) rows.push({ key: 'earlier:' + s.id, kind: 'earlier', s })
  if (q.said) {
    part('said', 'said', none, false)
    for (const s of q.said) rows.push({ key: 'said:' + s.id, kind: 'said', s })
  }
  return rows
}

/** How high a row will be, before it is drawn, see lib/rows.ts. */
export function guessRow(r: ListRow) {
  if (r.kind === 'part') return 44
  if (r.kind === 'earlier') return 52
  if (r.kind === 'said') return 54 + 44 * r.s.hits.length
  const works = worksOf(r.x).length,
    more = works > 6 || !!r.x.look?.past.length
  return 52 + 39 * Math.min(6, works) + (more ? 27 : 0)
}
