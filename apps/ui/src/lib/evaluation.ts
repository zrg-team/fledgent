import { finished, isRunning, type Evaluation, type LearnedFrom, type View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

const percent = (n: number) => Math.round(n * 100) + '%'

/** The tests of new skills that run now. */
export function running(a: View, from: LearnedFrom) {
  const run = a.evaluation?.[from]
  return isRunning(run) ? run : undefined
}
/** A test from sessions finds out on the way how many answers it needs. Mostly it is up to this. */
export const usualSteps = 15
/**
 * The test of the draft from sessions, from the click on. Its terminal knows first that it has begun
 * and that somebody has stopped it.
 */
export function sessionTest(a: View): Evaluation | undefined {
  const run = running(a, 'sessions'),
    { terminal } = a
  if (!terminal || run?.auto) return run
  if (terminal.ended) return run && run.since > terminal.ended.at ? run : undefined
  if (run) return run
  const item = { name: 'sessions', label: '', state: 'testing' as const, step: 0, steps: 0 }
  const { client, since } = terminal
  return { from: 'sessions', client, auto: false, since, pulse: Date.now(), items: [item] }
}
const scores = {
  added: 'review.scoreAdded',
  kept: 'review.scoreKept',
  stopped: 'review.scoreStopped',
} as const
/** What a run of tests led to, in words. Empty when nothing came to an end. */
export function outcomeOf(run: Evaluation, t: Translator) {
  const ended = finished(run)
  const [only] = ended
  if (only && ended.length === 1 && only.before !== undefined && only.after !== undefined)
    return t(scores[only.state as keyof typeof scores] ?? 'review.scoreSame', {
      before: percent(only.before),
      after: percent(only.after),
    })
  return (['added', 'same', 'kept', 'stopped', 'failed'] as const)
    .flatMap((state) => {
      const count = ended.filter((i) => i.state === state).length
      return count ? [t(`review.${state}`, { count })] : []
    })
    .join(' · ')
}
/** New skills from documents that nobody has tested yet. */
export const untested = (a: View) => (a.documents?.drafts ?? []).filter((s) => !s.test)
/** A draft from sessions that nobody goes on with unless the user does. */
export const needsUser = (a: View) => !!a.trial && !(a.grow?.sessions && a.trial.auto)
/** An agent that learns by itself, even from one source only, needs no button for a new skill. */
export const learnsAlone = (a: View) => !!a.grow?.sessions || !!a.grow?.documents
