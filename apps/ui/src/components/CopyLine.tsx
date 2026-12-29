import { Copy } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'

/** A text to take along, such as a path or a command. */
export function CopyLine({ text, copy }: { text: string; copy: (text: string) => void }) {
  const { t } = useI18n()
  return (
    <span className="cmd">
      <code>{text}</code>
      <button
        type="button"
        className="iconBtn small"
        data-tip={t('common.copyContent')}
        aria-label={t('common.copyContent')}
        onClick={() => copy(text)}
      >
        <Copy />
      </button>
    </span>
  )
}
