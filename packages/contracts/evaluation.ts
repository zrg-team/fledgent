import type { Text } from '@fledgent/i18n'
import type { Client } from './clients'

/** What an agent can learn from. */
export type LearnedFrom = 'sessions' | 'documents'

/** One skill that is tested, most often on its way from a draft to the agent. */
export type TestedSkill = {
  name: string
  label: string
  file?: string
  state:
    | 'waiting'
    | 'testing'
    /** Answers were better with it, so the agent has it now. */
    | 'added'
    /** Answers were not better with it, so it was left out. */
    | 'same'
    /** The agent had it before the test, and keeps it. */
    | 'kept'
    /** The agent had taken it by itself. Answers are not better with it, so it is not used now. */
    | 'stopped'
    | 'failed'
  /** Answers of the client so far. A test from sessions finds out on the way how many it needs. */
  step: number
  steps: number
  /** Share of right answers without and with it, from 0 to 1. */
  before?: number
  after?: number
  problem?: Text
}
/** A client tests skills in the background. Kept until the next run, so its result can be read. */
export type Evaluation = {
  from: LearnedFrom
  client: Client
  /** The agent started it by itself. */
  auto: boolean
  since: number
  /** The last sign of life. */
  pulse: number
  ended?: number
  items: TestedSkill[]
}
export type Evaluations = Partial<Record<LearnedFrom, Evaluation>>

/** A run that has been silent for longer was cut off, for example by a restart. */
export const silentAfter = 20000
export const isRunning = (run?: Evaluation): run is Evaluation =>
  !!run && !run.ended && Date.now() - run.pulse < silentAfter
/** Skills of a run that have their result. */
export const finished = (run: Evaluation) =>
  run.items.filter((i) => i.state !== 'waiting' && i.state !== 'testing')
/** A skill is worth its place only when answers get better with it. */
export const improves = (test: { with: number; without: number }) => test.with > test.without
