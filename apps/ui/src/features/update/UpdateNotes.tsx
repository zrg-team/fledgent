import { ExternalLink } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { noteLines, pageOf } from './model'

/** The few lines about a version. Everything else, with pictures, is on its page. */
export function UpdateNotes({ text, version }: { text: string; version: string | null }) {
  const { t } = useI18n()
  return (
    <div className="updateNotes">
      {noteLines(text).map(({ icon, words }, i) => (
        <p key={i} data-point={icon}>
          {words}
        </p>
      ))}
      {version && (
        <a className="link" href={pageOf(version)} target="_blank" rel="noreferrer">
          {t('update.page')}
          <ExternalLink size={12} />
        </a>
      )}
    </div>
  )
}
