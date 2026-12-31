import { clientFacts, type Client } from '@fledgent/contracts'
import { Cable, ChevronRight, GraduationCap, Sparkles } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { serverIcon } from '../../lib/servers'
import { listState, type ListState } from '../../lib/useAsk'
import { sharesOnly, type Way } from '../../lib/ways'
import type { Supplied, Supplies } from '../demand/rows'
import type { Session } from './counts'
import { toolsIn } from './examples'
import type { Open } from './nodes'

/** With more servers than this, the others are only in the list. */
const most = 5
type Server = Extract<Supplied, { kind: 'server' }>

/** Where the wire of something leads that gets into a session this way. One that waits has none. */
const ends: Partial<Record<Way, string>> = {
  demand: 'shell',
  client: 'own-supplies',
  given: 'own-supplies',
}

/** The MCP servers and skills of a project, as the sessions of one client get them. */
export function SupplyNodes({
  ctx,
  client,
  now,
  supplies: { servers, skills, waste },
  lists,
  port,
  open,
}: {
  ctx: Ctx
  client: Client
  now: Session
  supplies: Supplies
  lists: Record<string, ListState>
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  // By name, so that nothing changes its place when a switch is turned.
  const on = servers.filter((x) => x.way !== 'off').sort((x, y) => x.name.localeCompare(y.name)),
    shown = on.length > most + 1 ? on.slice(0, most) : on,
    more = on.length - shown.length,
    off = [...servers, ...skills].filter((x) => x.way === 'off').length
  const used = skills.filter((x) => x.way !== 'off'),
    skillEnds = [...new Set(used.map((x) => ends[x.way]))].join(' ')
  const list = () => open({ pane: 'supplies' })

  function about({ of: r, way, why }: Server) {
    const tools = toolsIn(r, t)?.map((x) => x.name)
    if (way === 'bound')
      return (
        <small className="cut" data-asks title={why}>
          {t('demand.way_bound')}: {why}
        </small>
      )
    if (tools?.length)
      return (
        <small className="cut" title={tools.join(', ')}>
          {tools.join(' · ')}
        </small>
      )
    if (tools) return <small className="cut">{t('freehand.noTools')}</small>
    if (why)
      return (
        <small className="cut" title={why}>
          {why}
        </small>
      )
    return (
      <small className="cut" data-asks={!!lists[r.key]?.problem || undefined}>
        {t(listState(r, lists[r.key], ctx))}
      </small>
    )
  }
  const members = [...shown.map((x) => 'server-' + x.id), ...(used.length ? ['skills'] : [])]
  return (
    <section className="node" data-move="supplies">
      <button
        className={now.mode === 'off' ? 'nodeHead isQuiet' : 'nodeHead'}
        {...port('supplies', '', members.join('\n'))}
        data-group
        onClick={list}
      >
        <Cable />
        <strong className="cut">{t('freehand.supplies')}</strong>
        <em className="onlyWide">{t(now.mode === 'off' ? 'freehand.atStart' : 'demand.way_demand')}</em>
        <ChevronRight />
      </button>
      {shown.map((x) => {
        const Icon = serverIcon(x.of),
          asks = x.way === 'client' && !x.use && !x.of.issue
        const end = ends[x.way] ?? ''
        return (
          <button
            key={x.id}
            className="nodeRow"
            // Whether a session gets one that its client asks about is not known.
            {...port('server-' + x.id, asks ? end + '~' : end)}
            onClick={() => open({ pane: 'server', key: x.id })}
          >
            <Icon />
            <span>
              <b className="cut">{x.name}</b>
              {about(x)}
            </span>
            <em>{toolsIn(x.of, t)?.length}</em>
          </button>
        )
      })}
      {!!used.length && (
        <button className="nodeRow" {...port('skills', skillEnds)} onClick={list}>
          <GraduationCap />
          <span>
            <b className="cut">{t('map.kitTitle')}</b>
            <small className="cut" title={used.map((x) => x.name).join(', ')}>
              {now.mode === 'all' && clientFacts[client].readsSkills
                ? t('demand.readsSkills', { client: names[client] })
                : used.map((x) => x.name).join(' · ')}
            </small>
          </span>
          <em>{t('features.skills', { count: used.length })}</em>
        </button>
      )}
      {sharesOnly(ctx.a) && <Line text={t('freehand.sharedOnly')} go={list} />}
      {!!waste.length && <Line icon text={t('freehand.unused', { count: waste.length })} go={list} />}
      {(more > 0 || off > 0 || !members.length) && (
        <Line
          text={
            [
              more > 0 && t('freehand.moreServers', { count: more }),
              off > 0 && t('demand.sum_off', { count: off }),
            ]
              .filter(Boolean)
              .join(' · ') || t('freehand.noSupplies')
          }
          go={list}
        />
      )}
    </section>
  )
}

function Line({ text, icon, go }: { text: string; icon?: boolean; go: () => void }) {
  return (
    <button className="nodeRow nodeSub" onClick={go}>
      {icon && <Sparkles />}
      <span>{text}</span>
      <ChevronRight />
    </button>
  )
}
