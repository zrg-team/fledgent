import { Plus, SquareTerminal } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** Beside the list of a project while none of its sessions is open. */
export function NoSession({ start }: { start: () => void }) {
  const { t } = useI18n()
  return (
    <div className="blank">
      <SquareTerminal />
      <h2>{t('terminals.noneOpen')}</h2>
      <p>{t('terminals.noneOpenBody')}</p>
      <button className="btn primary" onClick={start}>
        <Plus />
        {t('terminals.newSession')}
      </button>
    </div>
  )
}
