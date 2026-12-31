import type { Client } from '@fledgent/contracts'
import { ArrowLeft, ArrowUpRight, LoaderCircle, RefreshCw } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { CopyLine } from '../../components/CopyLine'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Standing } from '../../components/details/Standing'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { names, originLabel } from '../../lib/clients'
import type { ListState } from '../../lib/useAsk'
import { want } from '../../lib/wanted'
import type { Session } from '../freehand/counts'
import { lookUp, toolsIn, useTool } from '../freehand/examples'
import { ToolList } from '../mcp/ToolList'
import type { Supplied } from './rows'
import { SupplyMark, tones } from './SupplyMark'
import { useUse } from './useUse'

/** One MCP server or skill: how it gets into a session, what a session does with it, and its switch. */
export function SupplyDetails({
  ctx,
  client,
  now,
  x,
  state,
  ask,
  back,
}: {
  ctx: Ctx
  client: Client
  now: Session
  x: Supplied
  /** Whether its tools are being asked for, or why that did not work. */
  state?: ListState
  ask: () => void
  /** Shows the list again that it was opened from. */
  back?: () => void
}) {
  const { t } = useI18n()
  const name = { client: names[client] },
    { busy, flip } = useUse(ctx),
    server = x.kind === 'server',
    later = x.way === 'demand'
  const tools = x.kind === 'server' ? toolsIn(x.of, t) : undefined
  const lines = !later
    ? []
    : x.kind === 'server'
      ? [
          lookUp(now, { server: x.of.name }),
          ...(tools ?? []).slice(0, 1).map((tool) => useTool(now, client, x.of, tool, true)),
        ]
      : [lookUp(now, { skill: x.name })]
  function manage() {
    want(x.kind, x.id)
    ctx.go(server ? 'mcp' : 'skills')
  }
  return (
    <>
      {back && (
        <button className="link supplyBack" onClick={back}>
          <ArrowLeft />
          {t('freehand.supplies')}
        </button>
      )}
      <DetailsTitle
        mark={<SupplyMark x={x} />}
        kind={x.kind === 'server' ? originLabel(t, x.of.origin) : t('search.note_skill')}
      >
        {x.name}
      </DetailsTitle>
      {x.about && <p>{x.about}</p>}
      <Standing tone={tones[x.way]} word={t(`demand.way_${x.way}`, name)}>
        {x.why ?? t(`demand.${x.kind}_${x.way}`, name)}
      </Standing>
      {x.use && (
        <label className="keepLine">
          <span>
            <b>{t('demand.useHere')}</b>
            <small>{t('demand.untouched', name)}</small>
          </span>
          <Toggle on={x.use.on} label={t('demand.useHere')} disabled={busy} flip={() => flip(x)} />
        </label>
      )}
      <div className="detailsActs">
        <button className="btn" onClick={manage}>
          {t(server ? 'demand.toServers' : 'demand.toSkills')}
          <ArrowUpRight />
        </button>
        {state?.problem && (
          <button className="btn" onClick={ask}>
            {state.asking ? <LoaderCircle className="turning" /> : <RefreshCw />}
            {t('mcp.checkOne')}
          </button>
        )}
      </div>
      {!!lines.length && (
        <section>
          <h3>{t('demand.inSession')}</h3>
          {lines.map((text) => (
            <CopyLine key={text} text={text} copy={ctx.copy} />
          ))}
        </section>
      )}
      {x.kind === 'server' && <ToolList r={x.of} checking={!!state?.asking} />}
    </>
  )
}
