import type { MemoryTidy } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import type { ReactNode } from 'react'
import { Notice } from '../../../components/Notice'
import { Toggle } from '../../../components/Toggle'
import { useI18n } from '../../../i18n/I18nProvider'

/** So many places are named. */
const few = 4

/** Whether Fledgent looks by itself, in one place or in all of them. */
export function TidyAuto({
  of: { auto, except, problem },
  nameOf,
  who,
  busy,
  flip,
}: {
  of: MemoryTidy
  /** Only on the page for all places. */
  nameOf?: (place: string) => string
  /** Which client is asked, as soon as it is on. */
  who: ReactNode
  busy: boolean
  flip: () => void
}) {
  const { t } = useI18n()
  const more = except.length - few,
    others = nameOf && except.slice(0, few).map(nameOf).join(', ') + (more > 0 ? ` +${more}` : '')
  return (
    <section className="tidyAuto">
      <label className="keepLine">
        <span>
          <b>{t('tidy.auto')}</b>
          <small>{t(nameOf ? 'tidy.autoAbout' : 'tidy.autoAboutOne')}</small>
          {others && (
            <small className="tidyExcept">
              {t(auto ? 'tidy.autoNotIn' : 'tidy.autoIn', { names: others })}
            </small>
          )}
        </span>
        <Toggle on={auto} disabled={busy} label={t('tidy.auto')} flip={flip} />
      </label>
      {auto && who}
      {auto && problem && (
        <Notice kind="warn">{t('tidy.autoProblem', { problem: translateText(problem, t) })}</Notice>
      )}
    </section>
  )
}
