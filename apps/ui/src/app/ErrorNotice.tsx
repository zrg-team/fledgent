import { X } from 'lucide-react'
import { translateText, type Text } from '@fledgent/i18n'
import { Notice } from '../components/Notice'
import { useI18n } from '../i18n/I18nProvider'

export function ErrorNotice({ error, clear }: { error: Text; clear: () => void }) {
  const { t } = useI18n()
  if (!error) return null
  return (
    <Notice kind="warn">
      <div className="between">
        <span>{translateText(error, t)}</span>
        <button aria-label={t('app.dismissNotice')} onClick={clear}>
          <X size={16} />
        </button>
      </div>
    </Notice>
  )
}
