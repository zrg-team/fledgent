import { type Client, clients, type Machine } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'
import { names } from '../lib/clients'
import { Choices } from './Choices'
import { ClientLogo } from './ClientLogo'

/** The client of a new project. The app suggests one, and the user can take any other. */
export function ClientChoice({
  label,
  machine,
  chosen,
  choose,
}: {
  label: string
  /** Missing until this computer has been looked at. */
  machine?: Machine
  chosen?: Client
  choose: (c: Client) => void
}) {
  const { t } = useI18n()
  const missing = (c: Client) =>
    machine && !machine.clients[c] ? t('common.notInstalled', { client: names[c] }) : undefined
  const hint = chosen ? missing(chosen) : machine && t('common.noClient')
  return (
    <div className="formPart">
      <span className="formName">{label}</span>
      <Choices
        name="wide clientSeg"
        label={label}
        items={clients.map((c) => ({ id: c, name: <ClientLogo c={c} />, tip: missing(c) }))}
        chosen={chosen}
        choose={choose}
      />
      {hint && <small data-tone="ask">{hint}</small>}
    </div>
  )
}
