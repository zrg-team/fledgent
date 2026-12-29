import type { Route } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ArrowRight, ArrowUpRight, Cable } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { serverIcon, serverTitle } from '../../lib/servers'
import { countTools } from './counts'
import { serverSwaps } from './examples'
import type { Open } from './nodes'
import { listState, type ListState } from './useToolLists'

/** The MCP servers this agent uses. They are chosen on the MCP page, so nothing is set here. */
export function ServerNodes({
  ctx,
  lists,
  port,
  open,
}: {
  ctx: Ctx
  lists: Record<string, ListState>
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const on = ctx.a.freehand?.routes?.filter((r) => r.enabled) ?? []
  const manage = () => ctx.go('mcp')
  function about(r: Route) {
    const tools = serverSwaps(r, t)?.map((x) => x.name)
    if (r.issue)
      return (
        <small className="cut" data-asks>
          {translateText(r.issue, t)}
        </small>
      )
    if (tools?.length)
      return (
        <small className="cut" title={tools.join(', ')}>
          {tools.join(' · ')}
        </small>
      )
    if (tools) return <small className="cut">{t('freehand.noTools')}</small>
    return (
      <small className="cut" data-asks={!!lists[r.key]?.problem || undefined}>
        {t(listState(r, lists[r.key], ctx))}
      </small>
    )
  }
  return (
    <section className="node" data-move="servers">
      <button className="nodeHead" title={t('freehand.manageServers')} onClick={manage}>
        <Cable />
        <strong className="cut">{t('map.servers')}</strong>
        <em>{t('freehand.serverTools', { count: countTools(ctx.a, ctx.client).mcp })}</em>
        <ArrowUpRight />
      </button>
      {on.map((r) => {
        const Icon = serverIcon(r)
        return (
          <button
            key={r.key}
            className="nodeRow"
            {...port('server-' + r.key, 'shell')}
            onClick={() => open({ pane: 'server', key: r.key })}
          >
            <Icon />
            <span>
              <b className="cut">{serverTitle(r, t)}</b>
              {about(r)}
            </span>
            <em>{serverSwaps(r, t)?.length}</em>
          </button>
        )
      })}
      {!on.length && (
        <button className="nodeRow nodeSub" onClick={manage}>
          <span>{t('freehand.noServers')}</span>
          <ArrowRight />
        </button>
      )}
    </section>
  )
}
