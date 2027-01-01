import type { Client } from '@fledgent/contracts'
import { useI18n } from '../i18n/I18nProvider'
import { names } from '../lib/clients'
import { Choices } from './Choices'
import { ClientLogo } from './ClientLogo'

type Look = 'select' | 'names' | 'logos'
type Props<All extends string | undefined> = {
  /** From `clientsHere` or `useClients`, so that only what exists can be chosen. */
  list: readonly Client[]
  /** A list to open, or side by side with their names, or only their logos where room is scarce. */
  look?: Look
  label?: string
  disabled?: boolean
  client?: Client
  /** The words for all of them together, for a filter. That choice gives no client. */
  all?: All
  choose: (c: All extends string ? Client | undefined : Client) => void
}

/** Chooses among the clients on this computer. With one of them there is nothing to choose. */
export function ClientPicker<All extends string | undefined = undefined>({
  list,
  look = 'select',
  label,
  disabled,
  client,
  all,
  choose,
}: Props<All>) {
  const { t } = useI18n()
  if (list.length < 2) return null
  const name = label ?? t('common.chooseClient'),
    pick = (id: string) => choose(list.find((c) => c === id) as Client)
  if (look === 'select')
    return (
      <select
        aria-label={name}
        value={client ?? ''}
        disabled={disabled}
        onChange={(e) => pick(e.target.value)}
      >
        {all && <option value="">{all}</option>}
        {list.map((c) => (
          <option key={c} value={c}>
            {names[c]}
          </option>
        ))}
      </select>
    )
  return (
    <Choices
      label={name}
      chosen={client ?? ''}
      choose={pick}
      items={[
        ...(all ? [{ id: '', name: all, disabled }] : []),
        ...list.map((c) => ({
          ...{ id: c, disabled, name: <ClientLogo c={c} bare={look === 'logos'} /> },
          ...(look === 'logos' && { tip: names[c] }),
        })),
      ]}
    />
  )
}
