import {
  clients,
  tokenSum,
  type AgentTerminal,
  type Client,
  type Live,
  type LiveSession,
  type MemoryPage,
  type StorageTotals,
  type Usage,
  type View,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { dayOf, daysAgo } from '../../lib/dates'
import { isLost } from '../memory/model'
import { moodOf, nameOf as titleOf, type Mood } from '../terminals/model'
import { originOf, type Skill } from '../grown/growing'

/** The names in one line, as far as they are of use there. */
export function inLine(names: string[], most = 3) {
  const more = names.length - most
  return names.slice(0, most).join(' · ') + (more > 0 ? ' +' + more : '')
}

/** What the project was given, in the order of the map. */
export const supplies = ['instructions', 'mcp', 'kit', 'apps', 'cli', 'free', 'workspace'] as const
export type Supply = (typeof supplies)[number]

/** Opens these nodes and things, and brings the node of `port` into view. */
export type Reveal = (ids: string[], port: string) => void

/** One thing that the project has learned, and when. */
export type Lesson = {
  key: string
  kind: 'skill' | 'memory'
  name: string
  /** Where it is from, in a few words. */
  from: string
  at: number
  /** What to open to see it, and the node that it is in. */
  place: [ids: string[], port: string]
}
/** Everything that the project has learned, newest first. */
export function lessonsOf(skills: Skill[], memory: MemoryPage | undefined, t: Translator) {
  const list: Lesson[] = [
    ...skills
      .filter((x) => x.has)
      .map(
        (x): Lesson => ({
          ...{ key: 'skill ' + x.key, kind: 'skill', name: x.name, from: originOf(x, t), at: x.at },
          place: [['in-skill-' + x.key], 'skill-' + x.key],
        }),
      ),
    ...(memory?.list ?? []).map(
      (m): Lesson => ({
        ...{ key: 'memory ' + m.id, kind: 'memory', name: m.title, from: '', at: m.at },
        place: [['memory', 'in-memory-' + m.id], 'memory'],
      }),
    ),
  ]
  return list.sort((x, y) => y.at - x.at)
}

const week = 7
export const newOf = (list: Lesson[]) => list.filter((x) => x.at >= daysAgo(week - 1)).length

/** How much the project knew at the end of each day. What is older counts from the first day on. */
export function growth(list: Lesson[], days: number) {
  return Array.from({ length: days }, (_, i) => {
    const start = daysAgo(days - 1 - i),
      end = i === days - 1 ? Infinity : daysAgo(days - 2 - i)
    const known = list.filter((x) => x.at < end).length
    return { day: dayOf(start + 43200000), known, more: list.filter((x) => x.at >= start && x.at < end) }
  })
}

/** What came of something, in words. */
export const sayMade = (skills: number, memories: number, t: Translator) =>
  [
    skills && t('map.skillCount', { count: skills }),
    memories && t('overview.memories', { count: memories }),
  ].filter((x) => typeof x === 'string')

/** The clients that start with what the project knows. */
export const connected = (a: View) => clients.filter((c) => a.profiles[c].state !== 'absent')
/** The others that could be added: this computer has them, or they have worked here. */
export const addable = (a: View) =>
  clients.filter((c) => a.profiles[c].state === 'absent' && (a.available ? a.available[c] : true))
/** What keeps this client from starting with what the project knows by now. */
export function hurdle(a: View, c: Client) {
  const { state } = a.profiles[c]
  // Without its program, nobody can start it, whatever it would know.
  if (a.available && !a.available[c]) return 'missing'
  // Fledgent never writes over what somebody has changed.
  return state === 'modified' ? 'edited' : state === 'ready' ? undefined : 'older'
}

/** One session that runs now, with only as much as fits into a line. */
export type Run = Pick<LiveSession, 'id' | 'client' | 'state' | 'terminal' | 'key' | 'tree'> & {
  title: string | null
}
const turn = { waiting: 0, working: 1, unknown: 2, idle: 3 }
const stateOf = (mood: Mood): Run['state'] =>
  mood === 'starting'
    ? 'working'
    : mood === 'waiting' || mood === 'working' || mood === 'idle'
      ? mood
      : 'unknown'
/**
 * What waits for the user first, then what works. The app knows its own sessions best, so one that
 * has just been started is there at once.
 */
export function runsOf({ sessions }: Live, here: AgentTerminal[]): Run[] {
  const own = new Map(here.map((x) => [x.id, x]))
  const known = sessions.map((s) => {
    const { id, client, terminal, key, tree, started } = s,
      x = terminal ? own.get(terminal) : undefined
    if (terminal) own.delete(terminal)
    return {
      ...{ id, client, terminal, key, tree, started },
      state: x ? stateOf(moodOf(x)) : s.state,
      title: s.title ?? s.prompt ?? s.name,
    }
  })
  const fresh = [...own.values()].map((x) => ({
    ...{ id: x.id, client: x.client, terminal: x.id, key: x.resume ?? null, tree: null },
    ...{ started: x.since, state: stateOf(moodOf(x)), title: titleOf(x) },
  }))
  return [...fresh, ...known]
    .sort((x, y) => turn[x.state] - turn[y.state] || y.started - x.started)
    .map(({ started: _, ...run }) => run)
}

/** What the user has to decide, and how much that is. */
export function waitingOf(skills: Skill[], runs: Run[], memory?: MemoryPage) {
  const questions = runs.filter((r) => r.state === 'waiting'),
    drafts = skills.filter((x) => ['asks', 'failed', 'ready', 'old'].includes(x.state)),
    lost = (memory?.list ?? []).filter(isLost)
  return {
    questions,
    drafts,
    lost,
    count: questions.length + drafts.length + lost.length,
    /** What to open to decide it. Sessions with a question are in the list already. */
    nodes: [
      // Their rows are in view, and these show what they say. More at once would hide the rest.
      ...drafts.slice(0, 3).map((x) => 'in-skill-' + x.key),
      ...(lost.length ? ['memory'] : []),
    ],
  }
}
export type Waiting = ReturnType<typeof waitingOf>

/** Tokens of this project today and in the last seven days. */
export function tokensOf(usage: Usage | undefined, id: string) {
  if (!usage) return undefined
  const from = dayOf(daysAgo(week - 1) + 43200000),
    today = dayOf(Date.now())
  const own = usage.rows.filter((r) => r.agent === id && r.day >= from)
  const sum = (rows: typeof own) => rows.reduce((n, r) => n + tokenSum(r), 0)
  return { week: sum(own), today: sum(own.filter((r) => r.day === today)) }
}
/** The room that the sessions of this project take. */
export const bytesOf = (totals: StorageTotals | undefined, id: string) =>
  totals?.rows.filter((r) => r.agent === id).reduce((n, r) => n + r.bytes, 0)

/** How many of the last days the figures on the map show. */
export const span = 30
