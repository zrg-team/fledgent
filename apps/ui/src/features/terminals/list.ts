import {
  hasWords,
  type AgentTerminal,
  type Client,
  type ElsewhereSession,
  type SearchedSession,
  type StoredSession,
} from '@fledgent/contracts'
import { keyOf, moodOf, nameOf, titleOf, type Mood } from './model'

/** How the sessions of a part of the list are doing. */
export type Counts = { all: number; waiting: number; working: number }
/** What needs the user comes first, then what goes on, and then what is over, day by day. */
export type GroupKind = 'waiting' | 'working' | 'ready' | 'outside' | 'day' | 'month' | 'said'

/** A session that is over, whether its terminal is still there or only its conversation. */
export type Done = {
  key: string
  client: Client
  title: string | null
  /** The last thing the user asked for. It tells sessions with the same title apart. */
  prompt: string | null
  agent: string | null
  branch: string | null
  at: number
  mood: 'ended' | 'stopped' | 'failed'
  x?: AgentTerminal
  s?: StoredSession
}

export type ListRow = { key: string } & (
  | {
      kind: 'group'
      group: GroupKind
      /** What stays closed until the next start, see Fold.tsx. */
      id: string
      at?: number
      open: boolean
      /** Unknown while more of it has to be read. */
      count?: number
      /** The session on the page is in this part, and cannot be seen. */
      holds: boolean
      first: boolean
      /** The first day comes after everything that goes on. */
      over?: boolean
    }
  | { kind: 'here'; x: AgentTerminal; motionIndex?: number }
  | { kind: 'outside'; x: ElsewhereSession; motionIndex?: number }
  | { kind: 'over'; d: Done; same: number; open: boolean; inner: boolean }
  | { kind: 'moreDay'; id: string; next?: number; remaining?: number }
  /** The sessions that have been quiet for the longest time are behind one line. */
  | { kind: 'rest'; count: number; open: boolean; more: boolean }
  /** Brings all of the other windows into the app. */
  | { kind: 'bring' }
  | { kind: 'none' }
  | { kind: 'said'; s: SearchedSession }
)

export type ListTab = 'here' | 'outside'
type About = {
  list: AgentTerminal[]
  outside: ElsewhereSession[]
  /** The names of the projects. */
  names: Map<string, { name: string }>
  closed: ReadonlySet<string>
  /** Sessions with an answer that nobody has looked at yet. */
  fresh: ReadonlySet<string>
  /** Lines that show more than usual. */
  opened: ReadonlySet<string>
  words: string[]
  /**
   * The small tab: what goes on in the app, or in other windows. What is over is below both, because
   * it does not run anywhere any more. A search looks in both.
   */
  tab: ListTab
  /** Only some of them are wanted. Then all of those are there, also the quiet ones. */
  narrow?: boolean
  current?: string
  /** The page of one project. */
  only?: string
}

export const countsOf = (moods: Mood[]): Counts => ({
  all: moods.length,
  waiting: moods.filter((m) => m === 'waiting').length,
  working: moods.filter((m) => m === 'working').length,
})
export const outsideMood = (x: ElsewhereSession): Mood => (x.state === 'unknown' ? 'open' : x.state)
/** A line of its own opens the finished sessions of all projects, and stays like this. */
export const finishedId = 'all:finished'

/** So many quiet sessions are always there on the page of a project. */
const few = 5
export const groupOf = (mood: Mood) =>
  mood === 'waiting' ? 'waiting' : mood === 'working' || mood === 'starting' ? 'working' : 'ready'
const places = { waiting: 0, working: 1, ready: 2 }

type Timed = { mood: Mood; since: number; started: number }
const timesOf = (x: AgentTerminal): Timed => ({
  mood: moodOf(x),
  since: x.look?.since || x.since,
  started: x.since,
})
/** Whoever has waited longest comes first. Those that work keep their places, so nothing jumps. */
function compare(a: Timed, b: Timed) {
  const place = groupOf(a.mood)
  if (place !== groupOf(b.mood)) return places[place] - places[groupOf(b.mood)]
  if (place === 'waiting') return a.since - b.since
  return place === 'working' ? a.started - b.started : b.since - a.since
}
/** The sessions in the app in the order of the list, for the keys that go from one to the next. */
export const inOrder = (list: AgentTerminal[]) => [
  ...list
    .filter((x) => !x.ended)
    .map((x) => ({ x, ...timesOf(x) }))
    .sort(compare)
    .map(({ x }) => x),
  ...list.filter((x) => x.ended).sort((a, b) => b.ended!.at - a.ended!.at),
]

/**
 * What goes on: first what needs the user. What is over comes after it, see days.ts. The two are apart
 * because one of them changes all the time, and the other one can be very long.
 */
export function liveRows(q: About) {
  const { words, only, opened } = q
  const away = q.tab === 'outside' && !words.length
  const rows: ListRow[] = []
  const searched = words.length > 0
  const rests = opened.has('rest')
  const has = (...texts: (string | null | undefined)[]) => !searched || hasWords(texts.join(' '), words)
  const nameOfAgent = (id?: string | null) => q.names.get(id ?? '')?.name
  function group(about: { group: GroupKind; id: string; count?: number }, holds: boolean) {
    const open = searched || !q.closed.has(about.id)
    const first = !rows.length
    rows.push({ key: 'group:' + about.id, kind: 'group', ...about, open, holds: !open && holds, first })
    return open
  }

  type Live = Timed & { row: Extract<ListRow, { kind: 'here' | 'outside' }>; outside?: true }
  const live: Live[] = []
  // Count in list order before scrolling hides rows. Search shows both tabs in one list.
  let moving = 0
  function show({ row, mood }: Live) {
    if (mood === 'working' && moving < 10) row.motionIndex = moving++
    rows.push(row)
  }
  for (const x of q.list)
    if (
      !x.ended &&
      has(
        nameOf(x),
        x.memberName,
        x.look?.prompt,
        x.look?.name,
        x.task,
        x.look?.tree,
        nameOfAgent(x.agent),
      )
    )
      live.push({ row: { key: x.id, kind: 'here', x }, ...timesOf(x) })
  for (const x of q.outside)
    if (has(titleOf(x), x.name, x.prompt, x.dir, nameOfAgent(x.agent)))
      live.push({
        row: { key: keyOf(x), kind: 'outside', x },
        mood: outsideMood(x),
        since: x.since,
        started: x.started,
        outside: true,
      })
  for (const name of ['waiting', 'working', 'ready'] as const) {
    const mine = live.filter((x) => !!x.outside === away && groupOf(x.mood) === name)
    if (!mine.length) continue
    mine.sort(compare)
    const holds = mine.some((x) => x.row.key === q.current)
    if (!group({ group: name, id: 'now:' + name, count: mine.length }, holds)) continue
    // Among all projects, a session that only stays open is there when it has something new.
    const news = ({ row }: Live, i: number) =>
      row.key === q.current || (only ? i < few || mine.length === few + 1 : q.fresh.has(row.key))
    const cut = name === 'ready' && !searched && !q.narrow && !away ? mine.filter(news) : mine
    const all = cut.length === mine.length || rests
    for (const x of all ? mine : cut) show(x)
    if (cut.length < mine.length)
      rows.push({
        key: 'rest',
        kind: 'rest',
        count: mine.length - cut.length,
        open: all,
        more: cut.length > 0,
      })
  }
  // Those that come already, or wait for something there, cannot be brought.
  if (away && q.outside.filter((x) => !x.copy && !x.waits).length > 1)
    rows.push({ key: 'bring', kind: 'bring' })
  // What a search finds in other windows has a place of its own. Those that wait come first.
  const others = searched ? live.filter((x) => x.outside) : []
  if (others.length) {
    others.sort(compare)
    const holds = others.some((x) => x.row.key === q.current)
    if (group({ group: 'outside', id: 'now:outside', count: others.length }, holds)) others.forEach(show)
  }
  if (!live.some((x) => !!x.outside === away) && !searched && !only && !q.narrow)
    rows.push({ key: 'none', kind: 'none' })

  return rows
}

/** What a search has found in conversations. */
export const saidRows = (list: SearchedSession[], first: boolean): ListRow[] => [
  { key: 'group:said', kind: 'group', group: 'said', id: 'said', open: true, holds: false, first },
  ...list.map((s) => ({ key: 'said:' + s.id, kind: 'said' as const, s })),
]

/** How high a row will be, before it is drawn, see lib/rows.ts. */
export function guessRow(r: ListRow) {
  if (r.kind === 'group') return 40
  if (r.kind === 'over') return 56
  if (r.kind === 'moreDay') return 33
  if (r.kind === 'said') return 54 + 44 * r.s.hits.length
  if (r.kind === 'rest' || r.kind === 'bring') return 40
  if (r.kind === 'none') return 90
  return 70
}
