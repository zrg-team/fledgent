import { clientFacts, type Client } from '@fledgent/contracts'
import { Cable, House, Wrench } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import type { Supplies } from '../demand/rows'
import { amount, countTools, unknown, type Session } from './counts'
import type { Open } from './nodes'

/**
 * The way that goes past Freehand: what the client keeps doing itself. Both rows are always there, so
 * nothing moves when a switch is turned. One that has nothing to do steps back.
 */
export function OwnNodes({
  client,
  now: { bash, mode, direct },
  supplies: { servers, skills },
  port,
  open,
}: {
  client: Client
  now: Session
  supplies: Supplies
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const name = { client: names[client] },
    moved = bash ? 0 : countTools(client).replaced
  const here = (list: { way: string }[]) =>
    list.filter((x) => x.way === 'client' || x.way === 'given').length
  const [s, k] = [here(servers), here(skills)],
    idle = !s && !k
  const parts = [
    s > 0 && t('features.servers', { count: s }),
    k > 0 && t('features.skills', { count: k }),
  ].filter((x) => x !== false)
  const all = { count: moved + direct.count, more: direct.more }
  const about = idle
    ? t('freehand.ownNone')
    : !s && mode === 'all' && clientFacts[client].readsSkills
      ? t('features.whenNeeded', { what: fmt.list(parts) })
      : t('features.atStart', { what: fmt.list(parts) })
  return (
    <section className="node" data-move="own">
      <h2 className="nodeHead isQuiet">
        <House />
        <strong className="cut">{t('freehand.own', name)}</strong>
        {!unknown(all) && <em>{t('freehand.keptCount', { count: amount(fmt, all) })}</em>}
      </h2>
      <button
        className="nodeRow"
        data-idle={bash || undefined}
        {...port('own-builtin', bash ? 'client~' : 'client')}
        onClick={() => open({ pane: 'own' })}
      >
        <Wrench />
        <span>
          <b className="cut">{t('freehand.builtin')}</b>
          <small className="cut">{t(bash ? 'freehand.ownReplaced' : 'freehand.ownTools')}</small>
        </span>
        <em>{moved}</em>
      </button>
      <button
        className="nodeRow"
        data-idle={idle || undefined}
        {...port('own-supplies', idle ? 'client~' : 'client')}
        onClick={() => open({ pane: 'supplies' })}
      >
        <Cable />
        <span>
          <b className="cut">{t('freehand.supplies')}</b>
          <small className="cut">{about}</small>
        </span>
        <em>{amount(fmt, direct)}</em>
      </button>
    </section>
  )
}
