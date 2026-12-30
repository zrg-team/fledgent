import { clients, type TidyRun } from '@fledgent/contracts'
import { Square, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { elapsed } from '../../../lib/elapsed'
import { useSecond } from '../../../lib/useSecond'
import { TidyBar } from './TidyBar'

/** How far the look is that runs now, with the way to end it. */
export function TidyRunning({
  run,
  name,
  open,
  stop,
}: {
  /** Missing until the first answer about it. */
  run?: TidyRun | null
  /** The place, when it is not the one of this page. */
  name?: string
  /** Shows what is asked and answered, once there is something. */
  open?: () => void
  stop: () => Promise<unknown>
}) {
  const { t } = useI18n()
  const [stopping, setStopping] = useState(false)
  const now = useSecond()
  const client = run ? names[run.client] : ''
  const title = !run
    ? t('tidy.preparing')
    : name
      ? t('tidy.runIn', { client, name })
      : t('tidy.run', { client })
  return (
    <section className="tidyRunning">
      <div className="tidyWhat">
        {run && (
          <span data-client={run.client}>
            <Logo index={clients.indexOf(run.client)} />
          </span>
        )}
        <b role="status">{title}</b>
        <button
          className="btn small"
          disabled={!run || stopping}
          onClick={() => {
            setStopping(true)
            void stop().catch(() => setStopping(false))
          }}
        >
          <Square />
          {t(stopping ? 'tidy.stopping' : 'tidy.stop')}
        </button>
      </div>
      <TidyBar run={run} label={title} />
      <small>
        {run?.steps
          ? t('tidy.step', { step: Math.min(run.step + 1, run.steps), steps: run.steps })
          : t('tidy.preparing')}
        {!!run?.again && ' · ' + t('tidy.asksAgain', { count: run.again + 1 })}
        {run && ' · ' + elapsed(t, now - run.since)}
      </small>
      {!run?.auto && <small>{t('tidy.goOn')}</small>}
      {open && (
        <button className="link" onClick={open}>
          <SquareTerminal />
          {t('terminals.openRun')}
        </button>
      )}
    </section>
  )
}
