import { X } from 'lucide-react'
import { translateText, type Text } from '@fledgent/i18n'
import { Notice } from '../components/Notice'
import { useI18n } from '../i18n/I18nProvider'

export function ErrorNotice({
  error,
  clear,
  allow,
}: {
  error: Text
  clear: () => void
  /** Lets this project have more than 12 skills, for a change that was refused because of that. */
  allow?: () => void
}) {
  const { t } = useI18n()
  if (!error) return null
  return (
    <Notice kind="warn">
      <div className="between">
        <span>{translateText(error, t)}</span>
        {allow && typeof error !== 'string' && error.code === 'skillCompatibility' && (
          <button className="btn small" onClick={allow}>
            {t('grow.allowMoreSkills')}
          </button>
        )}
        <button aria-label={t('app.dismissNotice')} onClick={clear}>
          <X size={16} />
        </button>
      </div>
    </Notice>
  )
}
