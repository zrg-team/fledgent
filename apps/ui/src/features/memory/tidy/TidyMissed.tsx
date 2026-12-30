import { CircleAlert, RotateCw, SquareTerminal } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'

/** What the last look has left out, because it got no answer about it, and the way to ask again. */
export function TidyMissed({
  count,
  auto,
  who,
  open,
  retry,
}: {
  count: number
  /** The next look comes by itself. */
  auto: boolean
  /** Which client is asked. Another one can answer when this one has reached its limit. */
  who?: ReactNode
  /** Shows what the client has said, which is mostly the reason. */
  open?: () => void
  /** Asks only about these. */
  retry: () => void
}) {
  const { t } = useI18n()
  return (
    <section className="tidyMissed">
      <div className="tidyNote" data-open={!auto || undefined}>
        <CircleAlert />
        <span>
          <b>{t('tidy.missed', { count })}</b>
          <small>{t(auto ? 'tidy.missedAuto' : 'tidy.missedAbout')}</small>
        </span>
      </div>
      {who}
      <div className="tidyAgain">
        <button className="btn small" onClick={retry}>
          <RotateCw />
          {t('tidy.tryAgain')}
        </button>
        {open && (
          <button className="link" onClick={open}>
            <SquareTerminal />
            {t('terminals.openRun')}
          </button>
        )}
      </div>
    </section>
  )
}
