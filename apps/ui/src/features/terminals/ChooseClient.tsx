import { type Client, clients, type View } from '@fledgent/contracts'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere, startState } from '../../lib/here'

/** The clients on this computer, and how each one is. The chosen one stays even when it is gone. */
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
      {clientsHere(a, [chosen]).map((c) => (
        <button
          key={c}
          type="button"
          className="option"
          data-asks={startState(a, c) !== 'ready' || undefined}
          aria-pressed={chosen === c}
          onClick={() => choose(c)}
        >
          <Logo index={clients.indexOf(c)} />
          <b>{names[c]}</b>
          <i className="radio" />
          <small>{t(`terminals.client_${startState(a, c)}`)}</small>
        </button>
      ))}
    </div>
  )
}
