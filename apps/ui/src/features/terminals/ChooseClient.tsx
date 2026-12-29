import { type Client, clients, type View } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'

/** Whether this client can be started for this agent, and if not, why. */
export function stateOf(a: View, c: Client) {
  if (a.folderGone) return 'folderGone'
  if (!demo && !a.available?.[c]) return 'missing'
  return a.profiles[c].state === 'modified' ? 'modified' : 'ready'
}

export function ChooseClient({
  a,
  chosen,
  choose,
}: {
  a: View
  chosen: Client
  choose: (c: Client) => void
}) {
  const { t } = useI18n()
  return (
    <div className="options" role="group" aria-label={t('common.client')}>
      {clients.map((c) => (
        <button
          key={c}
          type="button"
          className="option"
          data-asks={stateOf(a, c) !== 'ready' || undefined}
          aria-pressed={chosen === c}
          onClick={() => choose(c)}
        >
          <Logo index={clients.indexOf(c)} />
          <b>{names[c]}</b>
          <i className="radio" />
          <small>{t(`terminals.client_${stateOf(a, c)}`)}</small>
        </button>
      ))}
    </div>
  )
}
