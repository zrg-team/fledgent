import { finished, type Evaluation } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'
import { names } from '../lib/clients'
import { usualSteps } from '../lib/evaluation'
import { Meter } from './Meter'

/** How far a client is with the tests of new skills. */
export function TestProgress({ run }: { run: Evaluation }) {
  const { t } = useI18n()
  const done = finished(run)
  const client = names[run.client],
    total = run.items.length
  const sum = (of: (i: Evaluation['items'][number]) => number) =>
    run.items.reduce((n, i) => n + of(i), 0)
  const steps = Math.max(
    sum((i) => i.steps),
    run.from === 'sessions' ? usualSteps : 1,
  )
  const part = Math.min(1, sum((i) => (done.includes(i) ? i.steps : i.step)) / steps)
  const text =
    total > 1
      ? t('review.progress', { client, done: done.length, total })
      : t('review.progressOne', { client })
  return (
    <div
      className="testProgress"
      role="progressbar"
      aria-label={text}
      aria-valuenow={Math.round(part * 100)}
    >
      <b>{text}</b>
      <Meter value={part} />
    </div>
  )
}
