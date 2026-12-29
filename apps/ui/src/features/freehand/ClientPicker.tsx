import type { Client } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'

/** Chooses among the clients on this computer. With one of them there is nothing to choose. */
export function ClientPicker({
  list,
  client,
  choose,
}: {
  list: Client[]
  client: Client
  choose: (c: Client) => void
}) {
  const { t } = useI18n()
  if (!list.length) return <small>{t('common.cliMissing')}</small>
  if (list.length < 2) return null
  return (
    <select
      aria-label={t('freehand.chooseClient')}
      value={client}
      onChange={(e) => choose(e.target.value as Client)}
    >
      {list.map((c) => (
        <option key={c} value={c}>
          {names[c]}
        </option>
      ))}
    </select>
  )
}
