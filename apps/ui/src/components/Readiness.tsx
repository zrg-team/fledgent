import { minExamples, type View } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'

/** How many of the examples a skill draft needs are in the scanned sessions. */
export function Readiness({ a }: { a: View }) {
  const { t } = useI18n()
  const found = a.scan.examples
  if (found === undefined) return <small className="readiness">{t('common.examplesUnknown')}</small>
  return (
    <span className="readiness" title={t('common.examplesHint')}>
      <span className="readySteps" aria-hidden="true">
        {Array.from({ length: minExamples }, (_, i) => (
          <i key={i} data-met={i < found || undefined} />
        ))}
      </span>
      {found < minExamples
        ? t('common.examplesFew', { found, need: minExamples })
        : t('common.examplesEnough', { found })}
    </span>
  )
}
