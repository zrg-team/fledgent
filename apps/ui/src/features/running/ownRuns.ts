import type {
  LiveQuestion,
  LiveRun,
  LiveSession,
  LiveStep,
  LiveTask,
  TerminalLook,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { LiveState } from '../../lib/useLive'
import { titleOf } from '../notices/model'

/** The activity of a session is counted like this, see engines/live. */
const periods = 30
const period = 20000

/** Named like the task of a session. */
const tasks = {
  memoryLook: 'running.run_memories',
  testDrafts: 'running.run_drafts',
  testSkills: 'running.run_skills',
  drive: 'running.run_sessions',
} as const satisfies Partial<Record<LiveRun['op'], string>>
const isTask = (op: LiveRun['op']): op is keyof typeof tasks => op in tasks
/** What the client is asked for. */
const taskOf = (op: LiveRun['op'], t: Translator) => (isTask(op) ? t(tasks[op]) : titleOf(op)(t))

/** One of its questions, by its number and what it is about. */
export const questionName = ({ id, about }: LiveQuestion, t: Translator) =>
  [t('running.question', { n: id }), about].filter(Boolean).join(' · ')

/** What happens right now. Between two questions Fledgent itself works with the answers. */
function doingIn(run: LiveRun, t: Translator): LiveStep {
  const { asked } = run,
    open = asked.filter((q) => !q.ended)
  const now = { took: null, failed: false }
  if (!open.length) {
    const at = Math.max(run.since, ...asked.map((q) => q.ended ?? 0))
    return { ...now, act: 'wait', label: t('tidy.preparing'), at }
  }
  const steps = Math.max(run.of, asked.length),
    step = asked.length - open.length + 1
  const at = Math.min(...open.map((q) => q.since))
  return { ...now, act: 'ask', label: t('tidy.step', { step, steps }), at }
}

/**
 * Work that Fledgent gives to a client itself, as a session like every other one. So it looks the
 * same on the map, in its details and in the list of Terminals.
 */
export function sessionOf(run: LiveRun, t: Translator, now = Date.now()): LiveSession {
  const { id, client, since, asked, load } = run,
    open = asked.filter((q) => !q.ended)
  const answered = asked.filter((q) => q.ended).sort((a, b) => b.ended! - a.ended!)
  const ends = Array.from({ length: periods }, (_, i) => now - (periods - 1 - i) * period)
  const none = { parent: null, detail: null, until: null, model: null, context: 0, tree: null }
  return {
    ...{ id, client, since, load, terminal: id, started: since, state: 'working' },
    ...{ title: taskOf(run.op, t), name: 'Fledgent', prompt: null, key: null, pid: null },
    ...{ model: null, effort: null, context: 0, window: null },
    ...{ branch: null, folder: null, tree: null, past: [], closes: true },
    // Its programs come and go with each question, so they are one line.
    processes: load.count
      ? [{ ...load, pid: 0, parent: null, name: client, command: client, task: null }]
      : [],
    doing: doingIn(run, t),
    steps: answered.map((q) => ({
      ...{ act: 'ask', label: questionName(q, t), at: q.since },
      ...{ took: q.ended! - q.since, failed: q.failed },
    })),
    beat: ends.map(
      (end) => asked.filter((q) => q.since < end && (q.ended ?? now) > end - period).length,
    ),
    // A single question is what the run itself does. Several of them go on side by side.
    tasks: (open.length > 1 ? open : []).map(
      (q): LiveTask => ({
        ...{ ...none, id: q.id, kind: 'question', title: questionName(q, t) },
        ...{ since: q.since, load: q.load },
        ...{
          doing: null,
          steps: [],
          beat: [],
          phases: [],
          done: 0,
          of: 0,
          output: null,
          line: null,
          port: null,
        },
      }),
    ),
  }
}
/** Whether a session is such a run. It works in a folder of its own, not in the project. */
export const isOwnRun = (s: Pick<LiveSession, 'id' | 'terminal'>) => s.terminal === s.id
/** The same for the list of Terminals. All questions are on the page of the run itself. */
export function lookOf(run: LiveRun, t: Translator): TerminalLook {
  const s = sessionOf(run, t)
  const { state, since, name, title, prompt, doing, steps, model, context, window, beat } = s
  const about = { state, since, name, title, prompt, doing, model, context, window, beat }
  return { ...about, last: steps[0] ?? null, tasks: [], past: [] }
}

/** What runs in a project, with the runs of Fledgent itself among the sessions. */
export function useOwnRuns(now: LiveState): LiveState {
  const { t } = useI18n(),
    { live } = now
  const shown = useMemo(() => {
    if (!live?.runs.length) return live
    const runs = live.runs.map((run) => sessionOf(run, t, live.at))
    return { ...live, sessions: [...live.sessions, ...runs] }
  }, [live, t])
  return shown === live ? now : { ...now, live: shown }
}
