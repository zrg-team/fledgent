import { clients } from '@fledgent/contracts'
import { BookOpen, ChevronRight, Play, SlidersHorizontal } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Logo } from '../../components/Logo'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { countTools } from './counts'
import type { Open } from './nodes'

/** Where everything ends up: the client with its short tool list. */
export function ClientNode({ ctx, port, open }: { ctx: Ctx; port: Port; open: Open }) {
  const { t } = useI18n()
  const { client } = ctx
  const { after, kept, mcp } = countTools(ctx.a, client)
  return (
    <div className="nodeStack" data-move="client">
      <div className="node hub" {...port('client')}>
        <Logo index={clients.indexOf(client)} />
        <b>{names[client]}</b>
        <strong>{after}</strong>
        <small>{t('freehand.tools')}</small>
        <small>{t('freehand.bashAndKept', { kept })}</small>
        {mcp > 0 && <small>{t('freehand.viaBash', { count: mcp })}</small>}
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
