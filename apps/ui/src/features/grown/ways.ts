import {
  clients,
  type Client,
  type Skill,
  type SkillTest,
  type TestedSkill,
  type View,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { needsUser, sessionTest, usualSteps } from '../../lib/evaluation'
import { rowsOf } from '../../lib/newSkills'
import { oldRoom } from '../../lib/skillRoom'
import { cameFrom, docFile, sessionClients, skillLabel } from '../../lib/skills'
import { grownOf, type Grown } from './model'

/** The three stops of every skill, from its source to the project. */
export const stages = ['draft', 'test', 'added'] as const
export type Stage = (typeof stages)[number]

export type WayState =
  /** A draft that waits for the user. */
  | 'asks'
  /** A draft whose test starts by itself. */
  | 'line'
  | 'testing'
  /** Nothing stands in the way of it, and the user decides. */
  | 'ready'
  | 'added'
  /** Answers were not better with it, so it was left out. */
  | 'same'
  /** Its test did not come to an end. */
  | 'failed'
  /** The project has changed since it was written, so it cannot be tested or added any more. */
  | 'old'

/** One skill and how far it has come. */
export type Way = {
  /** The same from the first draft on, so its row stays in its place. */
  key: string
  label: string
  skill?: Skill
  /** The one draft that `resolve` decides about: from sessions, or about a topic of a document. */
  trial?: boolean
  /** The document that it is from. One from sessions has clients instead. */
  file?: string
  clients: Client[]
  /** How many lines or sessions it is made of. */
  count: number
  state: WayState
  step: number
  steps: number
  before?: number
  after?: number
  /** The whole result of a draft that a client has tested. */
  test?: SkillTest
  problem?: TestedSkill['problem']
  /** Once the project has it, also while a new text for it is on its way. */
  grown?: Grown
  /** The project has it without a test, and tests it by itself. */
  soon?: boolean
  /** It is new and waits, because the project has as many skills as an older window can read. */
  held?: boolean
}

const keyOf = (s: Skill) => (s.origin === 'sleep' ? 'sessions' : s.name)
const firstLine = ({ skill }: Way) =>
  Math.min(...(skill?.source_trajectories ?? []).map((x) => Number(x.split('#L').at(-1)) || 0))

/** The draft from sessions, or the one about a topic of a document, which has no test. */
function fromTrial(a: View, t: Translator): Way | undefined {
  const { trial, terminal, evaluation } = a
  if (!trial) return undefined
  const { skill, baseline: before, candidate: after } = trial,
    old = trial.rev !== a.rev
  const rest = { trial: true, skill, clients: [], step: 0, steps: 0, before, after }
  if (trial.mode === 'resource')
    return (
      skill && {
        ...rest,
        key: skill.name,
        label: skillLabel(skill, t),
        file: docFile(skill),
        count: skill.source_trajectories.length,
        state: old ? 'old' : 'ready',
      }
    )
  const ids = [...trial.train, ...trial.validation],
    test = sessionTest(a)
  function state(): WayState {
    if (test) return 'testing'
    if (trial!.state === 'rejected') return 'same'
    if (old) return 'old'
    if (trial!.state === 'review') return 'ready'
    if (!needsUser(a)) return 'line'
    return terminal?.ended?.code && !terminal.ended.stopped ? 'failed' : 'asks'
  }
  const now = state(),
    [last] = evaluation?.sessions?.items ?? []
  return {
    ...rest,
    key: 'sessions',
    label: t('common.checkCommandChoice'),
    clients: clients.filter((c) => cameFrom(ids, c)),
    count: ids.length,
    state: now,
    step: test?.items[0]?.step ?? 0,
    // It finds out on the way how many answers it needs.
    steps: Math.max(usualSteps, test?.items[0]?.steps ?? 0),
    problem: now === 'failed' && last?.state === 'failed' ? last.problem : undefined,
  }
}

/** Every skill with its source and its state, in the order of the sources. */
export function waysOf(a: View, t: Translator): Way[] {
  const alone = !!a.grow?.documents
  const has = grownOf(a, t).map((g): Way => {
    const { s, testing, scores, fromDocument } = g
    return {
      key: keyOf(s),
      label: g.label,
      skill: s,
      file: fromDocument ? docFile(s) : undefined,
      clients: sessionClients(s),
      count: s.source_trajectories.length + (s.validation?.length ?? 0),
      state: testing?.state === 'testing' ? 'testing' : 'added',
      step: testing?.step ?? 0,
      steps: testing?.steps ?? 0,
      before: scores[0]?.before,
      after: scores[0]?.after,
      grown: g,
      soon: fromDocument && alone && !scores.length,
    }
  })
  const states = {
    new: alone ? 'line' : 'asks',
    waiting: 'line',
    testing: 'testing',
    same: 'same',
    // A project that learns by itself also tries again by itself.
    failed: alone ? 'line' : 'failed',
  } as const
  const drafts = rowsOf(a, t).flatMap((r): Way[] => {
    if (r.state === 'added') return []
    const { name: key, label, file, skill, step, steps, before, after, problem } = r,
      count = skill.source_trajectories.length,
      state = states[r.state],
      test = a.documents?.drafts.find((d) => d.name === key)?.test
    const how = { state, step, steps, before, after, test, problem }
    return [{ key, label, skill, file, clients: [], count, ...how }]
  })
  const trial = fromTrial(a, t),
    known = new Set(trial && [trial.key]),
    all = trial ? [trial] : []
  // A new text for a skill that the project has already is shown as what happens now.
  for (const w of [...drafts, ...has]) {
    if (!known.has(w.key)) all.push(w)
    known.add(w.key)
  }
  const full = oldRoom(a) <= 0
  for (const w of all) {
    w.grown ??= has.find((x) => x.key === w.key)?.grown
    w.held = full && !w.grown && (open(w) || w.state === 'line' || w.state === 'ready')
  }
  return all.sort(
    (x, y) =>
      Number(!!x.file) - Number(!!y.file) ||
      (x.file ?? '').localeCompare(y.file ?? '') ||
      firstLine(x) - firstLine(y),
  )
}

export function stageOf({ state, before }: Pick<Way, 'state' | 'before'>): Stage {
  if (state === 'added') return 'added'
  const tested = ['testing', 'same', 'failed'].includes(state)
  return tested || (state === 'ready' && before !== undefined) ? 'test' : 'draft'
}
/** The user can start its test. */
export const open = ({ state }: Pick<Way, 'state'>) => state === 'asks' || state === 'failed'
/** Nothing goes on with it until the user has decided something. */
export const asks = (w: Pick<Way, 'state'>) => open(w) || w.state === 'ready' || w.state === 'old'

/** The files with their skills, in the order of the skills, so that no wire crosses another one. */
export function filesOf<T extends { file?: string }>(skills: T[]) {
  const files = new Map<string, T[]>()
  for (const x of skills) if (x.file) files.set(x.file, [...(files.get(x.file) ?? []), x])
  return [...files]
}

/** Files that it reads, with those that have taught something before and are no longer read. */
export const filesRead = (a: View, skills: { file?: string }[]) =>
  new Set([...Object.keys(a.documents?.files ?? {}), ...skills.flatMap((x) => x.file ?? [])]).size

/** Line numbers in a few characters: 63–66, 70. */
export function rangesOf(s?: Skill) {
  const lines = (s?.source_trajectories ?? [])
    .map((x) => Number(x.split('#L').at(-1)))
    .filter(Number.isFinite)
    .sort((x, y) => x - y)
  const parts: [number, number][] = []
  for (const n of lines) {
    const last = parts.at(-1)
    if (last && n <= last[1] + 1) last[1] = n
    else parts.push([n, n])
  }
  return parts.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ')
}
export const nameOf = (file: string) => file.split(/[\\/]/).at(-1)!
