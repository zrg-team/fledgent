import { clients, type Client } from '@fledgent/contracts'
import { BookOpen, ChevronRight, Play, SlidersHorizontal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { amount, lookups, unknown, type Session } from './counts'
import type { Open } from './nodes'

/** Where everything ends up: the client with the tools that its session starts with. */
export function ClientNode({
  ctx,
  client,
  now: { bash, looksUp, own, direct, later, total },
  port,
  open,
}: {
  ctx: Ctx
  client: Client
  now: Session
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const parts = [
    bash && t('freehand.partBash'),
    looksUp && t('freehand.partLook', { count: lookups.length }),
    t('freehand.partOwn', { count: own }),
    unknown(direct)
      ? t('freehand.partSome')
      : direct.count > 0 && t('freehand.partDirect', { count: amount(fmt, direct) }),
  ].filter(Boolean)
  return (
    <div className="nodeStack" data-move="client">
      <div className="node hub toolHub" {...port('client')}>
        <Logo index={clients.indexOf(client)} />
        <b>{names[client]}</b>
        <strong>{amount(fmt, total)}</strong>
        <small>{t('freehand.tools')}</small>
        <small>{parts.join(' + ')}</small>
        <small>
          {later.count > 0 || later.more
            ? t('freehand.later', { count: amount(fmt, later) })
            : t('freehand.noneLater')}
        </small>
      </div>
      <button className="btn primary" onClick={() => ctx.run(ctx.a.id, client)}>
        <Play />
        <span className="cut">{t('freehand.runWith', { client: names[client] })}</span>
      </button>
      <div className="nodeLinks">
        <button className="btn ghost small" onClick={() => open({ pane: 'options' })}>
          <SlidersHorizontal />
          <span className="cut">{t('freehand.options')}</span>
          <ChevronRight className="onlyWide" />
        </button>
        <button className="btn ghost small" onClick={() => open({ pane: 'guide' })}>
          <BookOpen />
          <span className="cut">{t('freehand.guide')}</span>
          <ChevronRight className="onlyWide" />
        </button>
      </div>
    </div>
  )
}
