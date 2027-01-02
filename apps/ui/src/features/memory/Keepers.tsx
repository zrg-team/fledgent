import { clientFacts, clients, type Client, type MemoryKeeper } from '@fledgent/contracts'
import { ChevronRight, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names, ownText } from '../../lib/clients'

/** Whether a client writes down by itself what it learns. `shares`: a project has one memory for all. */
export function keeperState(k: MemoryKeeper, here: boolean, shares: boolean) {
  if (!here) return 'memory.keeperMissing'
  if (shares) return 'memory.keeperShares'
  if (!clientFacts[k.client].memory.writes) return 'memory.keeperNone'
  return k.on ? 'memory.keeperOn' : 'memory.keeperOff'
}

/** They stay as somebody has left them, also on the page of another project. */
const left = new Map<string, boolean>()

/** What else there is to know, in one line below the list that opens. */
export function Base({
  id,
  title,
  open,
  children,
}: {
  id: string
  title: string
  /** Until somebody opens or closes it. */
  open: boolean
  children: ReactNode
}) {
  return (
    <details
      className="memBase"
      open={left.get(id) ?? open}
      onToggle={(e) => {
        // The browser also tells of the first time that it is drawn.
        if (e.currentTarget.open !== (left.get(id) ?? open)) left.set(id, e.currentTarget.open)
      }}
    >
      <summary>
        {title}
        <ChevronUp />
      </summary>
      <div>{children}</div>
    </details>
  )
}
/** One line in it: what it is, a word about it, and at the right how much. */
export function BaseRow({
  mark,
  name,
  about,
  client,
  chosen,
  open,
  children,
}: {
  mark: ReactNode
  name: string
  about: string
  /** Gives the mark the color of a client. */
  client?: Client
  chosen?: boolean
  open: () => void
  children?: ReactNode
}) {
  return (
    <button className="memBaseRow" aria-current={chosen || undefined} onClick={open}>
      <span className="tile" data-client={client}>
        {mark}
      </span>
      <span className="memName">
        <b className="cut">{name}</b>
        <small className="cut">{about}</small>
      </span>
      {children}
      <ChevronRight />
    </button>
  )
}

/** How each client remembers, and how much. */
export function Keepers({
  list,
  count,
  here,
  shares,
  chosen,
  open,
  shown,
}: {
  list: MemoryKeeper[]
  /** How many of the memories on this page each one has written. */
  count: Record<Client, number>
  /** The clients on this computer. */
  here: readonly Client[]
  /** Here or in a project, all clients write to one memory. */
  shares: boolean
  chosen?: Client
  open: (client: Client) => void
  shown: boolean
}) {
  const { t, fmt } = useI18n()
  return (
    <Base id="keepers" title={t('memory.keepers')} open={shown}>
      {list.map((k) => (
        <BaseRow
          key={k.client}
          client={k.client}
          mark={<Logo index={clients.indexOf(k.client)} />}
          name={names[k.client]}
          about={
            !here.includes(k.client)
              ? t('memory.keeperMissing')
              : shares
                ? t('memory.keeperShares')
                : (ownText(t, k.client, 'remembers') ?? t('memory.keeper'))
          }
          chosen={k.client === chosen}
          open={() => open(k.client)}
        >
          <strong>{fmt.number(count[k.client])}</strong>
        </BaseRow>
      ))}
    </Base>
  )
}
