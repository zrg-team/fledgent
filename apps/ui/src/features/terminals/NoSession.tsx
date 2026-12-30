import { Plus, SquareTerminal } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** What the keys of the page do, see Terminals.tsx. */
const keys = [
  ['terminals.keysNext', 'Ctrl', 'Shift', '↓'],
  ['terminals.keysFind', 'Ctrl', 'Shift', 'F'],
  ['terminals.keysList', 'F6'],
] as const

/** Beside the list of a project while none of its sessions is open. */
export function NoSession({ start }: { start: () => void }) {
  const { t } = useI18n()
  return (
    <div className="blank">
      <SquareTerminal />
      <h2>{t('terminals.noneOpen')}</h2>
      <p>
        {t('terminals.noneOpenBody')} {t('terminals.keepRunning')}
      </p>
      <button className="btn primary" onClick={start}>
        <Plus />
        {t('terminals.newSession')}
      </button>
      <dl className="tmHints">
        {keys.map(([name, ...parts]) => (
          <div key={name}>
            <dt>{t(name)}</dt>
            <dd>
              {parts.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
