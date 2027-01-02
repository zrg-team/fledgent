import { ownTestLimit, type Client } from '@fledgent/contracts'
import { ArrowRight } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { countTools } from '../freehand/counts'
import { TalkArt } from '../features/art'
import { burst } from './effects'
import { asksADay, looksFor, type Autos, type Plan } from './model'
import { CleanArt, DemandArt, FreeArt, GrowArt, SyncArt } from './PowerArt'
import type { Show } from './World'

/** What happens without a click. Each card shows what it does, and only moves while it is on. */
export function Powers({
  plan,
  clients,
  client,
  busy,
  waits,
  what,
  files,
  change,
  setShow,
  next,
}: {
  plan: Plan
  clients: readonly Client[]
  /** Whose plan is used for the questions. */
  client: Client
  busy: boolean
  /** The user has to answer something first. */
  waits: boolean
  /** The project, which can still be called something else. */
  what: ReactNode
  /** Where its files go. */
  files: ReactNode
  change: (part: Partial<Plan>) => void
  setShow: (show: Show) => void
  next: () => void
}) {
  const { t } = useI18n()
  const { autos, from, rule } = plan
  useEffect(() => setShow({ away: true }), [])
  const sum = asksADay(autos, from),
    apart = !autos.sync && from.memories > 0
  const later =
    rule === 'newer' || rule === 'most'
      ? t(`setup.later_${rule}`)
      : t('setup.later_client', { client: names[rule] })
  const card = (
    id: keyof Autos,
    name: string,
    about: string,
    takes: string,
    art: ReactNode,
    ask = false,
  ) => (
    <button
      key={id}
      className="obPower"
      role="switch"
      aria-checked={autos[id]}
      disabled={busy}
      onClick={(e) => {
        if (!autos[id]) burst(e.currentTarget.querySelector('.obArt'), 'good', 26)
        change({ autos: { ...autos, [id]: !autos[id] } })
      }}
    >
      <span className="obArt" aria-hidden="true">
        {art}
      </span>
      <span className="obPowerName">
        <b>{name}</b>
        <span className="switch" aria-hidden="true" data-on={autos[id] || undefined}>
          <span />
        </span>
      </span>
      <span className="obPowerAbout">{about}</span>
      <small data-ask={ask || undefined}>{takes}</small>
    </button>
  )
  return (
    <div className="obPowers">
      <header className="obHead">
        {what}
        <h1>{t('setup.powersTitle')}</h1>
        <p>{t('setup.powersSub')}</p>
      </header>
      <div className="obCards">
        {card(
          'sync',
          t('setup.auto_sync'),
          t('setup.syncAbout') + ' ' + later,
          apart ? t('setup.apart', { count: from.memories }) : t('setup.syncTakes'),
          <SyncArt clients={clients} />,
          apart,
        )}
        {card(
          'memories',
          t('setup.auto_clean'),
          t('setup.cleanAbout'),
          t('setup.perDay', { count: looksFor(from.memories) }),
          <CleanArt />,
        )}
        {card(
          'sessions',
          t('setup.auto_grow'),
          t('setup.growAbout'),
          t('setup.perDay', { count: ownTestLimit }),
          <GrowArt />,
        )}
        {card(
          'onDemand',
          t('setup.auto_demand'),
          t('setup.demandAbout'),
          t('setup.noPlan'),
          <DemandArt />,
        )}
        {card(
          'freehand',
          t('setup.auto_free'),
          t('setup.freeAbout', { client: names[client], ...countTools(client) }),
          t('setup.noPlan'),
          <FreeArt />,
        )}
        {card(
          'messages',
          t('messages.auto'),
          t('messages.autoAbout'),
          t('messages.autoTakes'),
          <TalkArt />,
        )}
      </div>
      {files}
      <footer className="obFoot">
        <button className="btn primary obLarge obNext" disabled={busy || waits} onClick={next}>
          {t('setup.finish')}
          <ArrowRight />
        </button>
        <p className="obQuiet" role="status">
          {sum
            ? t('setup.sum', { count: sum, client: names[client] }) +
              (autos.messages ? ' ' + t('messages.sumToo') : '')
            : t(autos.messages ? 'messages.sumOnly' : 'setup.sumNone')}
        </p>
      </footer>
    </div>
  )
}
