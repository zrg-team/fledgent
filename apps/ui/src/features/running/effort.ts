import type { LiveUsual, LiveWork } from '@fledgent/contracts'
import { ownOf } from './files'
import type { Session } from './model'

/**
 * How complicated a session is, from 0 to 100. Only its log is read for that, and no model is asked.
 *
 * Each number is compared with what is usual in this project: x / (x + usual). The usual number gives
 * 50, twice as much gives 67, and nine times as much gives 90. So no limit has to be chosen, and one
 * huge number can not hide the others. When a client does not record something, the rest counts for more.
 */
const weights = {
  turns: 0.2,
  thinking: 0.2,
  active: 0.2,
  tokens: 0.2,
  files: 0.1,
  helpers: 0.05,
  failed: 0.05,
} as const
export type PartKey = keyof typeof weights
export const partKeys = Object.keys(weights) as PartKey[]

export const levels = ['simple', 'usual', 'complex', 'very'] as const
export type Level = (typeof levels)[number]
const levelOf = (score: number): Level =>
  score < 30 ? 'simple' : score < 55 ? 'usual' : score < 75 ? 'complex' : 'very'

/** What was new for the model or came from it. What it reads again from the cache with each step is not. */
export const freshOf = (work: LiveWork) => work.fresh + work.written + work.out

/** The work in a session, and how many files it has changed itself. */
type Figures = { work: LiveWork; changed: number }
const valuesOf = ({ work, changed }: Figures): Record<PartKey, number | null> => ({
  turns: work.turns,
  thinking: work.thinking,
  active: work.active,
  tokens: freshOf(work),
  files: changed,
  helpers: work.helpers,
  failed: work.failed,
})

/** What is usual in a project, and how complicated its last sessions were. */
export type Usual = Record<PartKey, number> & { scores: number[] }
/** For a project with too few sessions: the middle of 38 real ones. */
const start: Record<PartKey, number> = {
  ...{ turns: 4, thinking: 110, active: 3600000, tokens: 765000 },
  ...{ files: 6, helpers: 2, failed: 5 },
}
/** With fewer sessions than this, one of them would change too much. */
export const enough = 10
function middle(list: number[]) {
  const all = list.toSorted((a, b) => a - b),
    half = all.length >> 1
  return all.length % 2 ? all[half]! : ((all[half - 1] ?? 0) + (all[half] ?? 0)) / 2
}
/** `last` are the figures of the last sessions. Those that nobody has used say nothing. */
export function usualOf(last: LiveUsual['sessions']): Usual {
  const used = last.filter((s) => s.work.turns > 0 && freshOf(s.work) > 0)
  if (used.length < enough) return { ...start, scores: [] }
  const all = used.map(valuesOf)
  const usual = Object.fromEntries(
    partKeys.map((key) => {
      const known = all.map((x) => x[key]).filter((x) => x !== null)
      // Most sessions have no sub-agent, for example. Then the first one would already be a lot.
      return [key, middle(known) || start[key]]
    }),
  ) as Record<PartKey, number>
  const scores = used.map((s) => effortOf(s, { ...usual, scores: [] }).score)
  return { ...usual, scores }
}

export type Part = { key: PartKey; value: number; share: number }
export type Effort = {
  score: number
  level: Level
  parts: Part[]
  /** What is most above the usual. */
  most: PartKey[]
  /** How many of the last sessions were simpler. */
  above: number
  of: number
}
/** Undefined for a session of which nothing is known, or not yet. */
export const effortIn = (s: Session, usual?: Usual) =>
  s.work && usual ? effortOf({ work: s.work, changed: ownOf(s.files).length }, usual) : undefined
export function effortOf(figures: Figures, usual: Usual): Effort {
  const values = valuesOf(figures)
  const parts = partKeys.flatMap((key): Part[] => {
    const value = values[key]
    return value === null ? [] : [{ key, value, share: value / (value + usual[key]) }]
  })
  const whole = parts.reduce((n, p) => n + weights[p.key], 0)
  const score = Math.round((100 * parts.reduce((n, p) => n + p.share * weights[p.key], 0)) / whole)
  const most = parts
    .filter((p) => p.share > 0.55)
    .sort((a, b) => (b.share - 0.5) * weights[b.key] - (a.share - 0.5) * weights[a.key])
    .slice(0, 2)
    .map((p) => p.key)
  const above = usual.scores.filter((x) => x < score).length
  return { score, level: levelOf(score), parts, most, above, of: usual.scores.length }
}
