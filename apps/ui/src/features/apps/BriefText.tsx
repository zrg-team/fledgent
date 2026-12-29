import { maxBrief } from '@fledgent/contracts'
import { RotateCcw } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { tokensOf } from './model'

/** The field with the instructions of an app, and the way back to the original ones. */
export function BriefText({
  text,
  original,
  change,
}: {
  text: string
  /** Absent when this version of Fledgent has no such app. */
  original?: string
  change: (text: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="briefText">
      <textarea
        aria-label={t('apps.briefLabel')}
        maxLength={maxBrief}
        rows={14}
        spellCheck={false}
        value={text}
        onChange={(e) => change(e.target.value)}
      />
      <div className="between">
        <small>{t('apps.tokens', { count: tokensOf(text) })}</small>
        {original !== undefined && text !== original && (
          <button type="button" className="link" onClick={() => change(original)}>
            <RotateCcw />
            {t('apps.briefReset')}
          </button>
        )}
      </div>
    </div>
  )
}
