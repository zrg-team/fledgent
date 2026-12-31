import type { TidyEffort } from '@fledgent/contracts'
import { TextSearch } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { about } from './model'

/** Memories that a search finds only by their own words, and the way to change that for all of them. */
export function TidyWordless({
  effort: e,
  auto,
  who,
  sends,
  start,
}: {
  effort: TidyEffort
  /** It comes by itself. */
  auto: boolean
  who?: ReactNode
  /** Where their text goes. */
  sends: string
  start: () => void
}) {
  const { t, fmt } = useI18n()
  return (
    <section className="tidyMissed">
      <div className="tidyNote">
        <TextSearch />
        <span>
          <b>{t('tidy.wordless', { count: e.notes })}</b>
          <small>{t(auto ? 'tidy.wordlessAuto' : 'tidy.wordlessAbout')}</small>
        </span>
      </div>
      {!auto && (
        <>
          {who}
          <div className="tidyAgain">
            <button className="btn small" onClick={start}>
              {t('tidy.addWords')}
            </button>
            <small>
              {[
                t('tidy.questions', { count: e.questions }),
                t('tidy.tokens', { count: fmt.number(about(e.tokens)) }),
              ].join(' · ')}
            </small>
          </div>
          <small>{sends}</small>
        </>
      )}
    </section>
  )
}
