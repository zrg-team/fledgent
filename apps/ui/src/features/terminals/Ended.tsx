import { RotateCw } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** The conversation stays readable. Only a live terminal accepts a message. */
export function Ended({
  message,
  busy,
  resume,
  remove,
}: {
  message: string
  busy: boolean
  resume?: () => void
  remove?: () => void
}) {
  const { t } = useI18n()
  return (
    <footer className="tmEnded">
      <p role="status">{message}</p>
      <div className="flex">
        {remove && (
          <button className="btn ghost" disabled={busy} onClick={remove}>
            {t('terminals.remove')}
          </button>
        )}
        {resume && (
          <button className="btn primary" disabled={busy} onClick={resume}>
            <RotateCw />
            {t(busy ? 'terminals.starting' : 'terminals.resume')}
          </button>
        )}
      </div>
    </footer>
  )
}
