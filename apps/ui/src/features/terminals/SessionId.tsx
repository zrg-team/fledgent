import { Copy } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** The ID that the client gave a session, and the way to take it along. */
export type Named = { id: string; copy: (id: string) => void }

export function SessionId({ id, copy }: Named) {
  const { t } = useI18n()
  return (
    <button
      type="button"
      className="tmId"
      data-tip={t('terminals.copyId')}
      aria-label={t('terminals.copyId') + ': ' + id}
      onClick={() => copy(id)}
    >
      <span className="cut">{id}</span>
      <Copy />
    </button>
  )
}
