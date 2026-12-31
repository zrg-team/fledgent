import { loadsOnDemand, onDemand, usesFreehand, type Client, type Route } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ExternalLink, KeyRound, LoaderCircle, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Standing as StandingLine } from '../../components/details/Standing'
import { CheckList, worstFirst } from '../../components/shelf/CheckList'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { clientOf, originLabel } from '../../lib/clients'
import { inUse, serverWay } from '../../lib/ways'
import { describe, presetOfRoute, serverTitle } from '../../lib/servers'
import type { ListState } from '../../lib/useAsk'
import { AddToMember } from '../team/AddToMember'
import type { Dialog } from './catalog'
import { routeChecks } from './checks'
import { EnableServer } from './EnableServer'
import { ServerCommands } from './ServerCommands'
import { ServerMark } from './ServerMark'
import { InstallInClient } from './InstallInClient'
import { canAsk, isOwn, toneOf, type Standing } from './standing'
import { ToolList } from './ToolList'

/** Everything about one server of this agent, and what can be done with it. */
export function ServerPanel({
  ctx,
  r,
  standing,
  state,
  close,
  ask,
  choose,
}: {
  ctx: Ctx
  r: Route
  standing: Standing
  state?: ListState
  close: () => void
  ask: () => void
  choose: (dialog: Dialog) => void
}) {
  const { t } = useI18n()
  const listed = presetOfRoute(r),
    checking = standing === 'checking',
    asks = canAsk(r, standing),
    way = serverWay(ctx.a, r, clientOf(r) ? (r.origin as Client) : ctx.client)
  return (
    <DetailsPanel of={r.key} close={close}>
      <DetailsTitle
        mark={<ServerMark r={r} standing={standing} />}
        kind={
          originLabel(t, r.origin) +
          (r.origin !== 'builtin' && r.origin !== 'local'
            ? ' · ' + (r.projectFile || t(r.scope === 'repo' ? 'mcp.currentRepo' : 'mcp.personal'))
            : '')
        }
      >
        {serverTitle(r, t)}
      </DetailsTitle>
      <p>{describe(r, t)}</p>
      <StandingLine tone={toneOf(standing)} word={t(`mcp.result_${standing}`, { client: clientOf(r) })}>
        {standing === 'bound' && r.bound
          ? translateText(r.bound, t)
          : t(`mcp.why_${standing}`, { name: ctx.a.name, client: clientOf(r) })}
      </StandingLine>
      {(asks || r.localId) && (
        <div className="detailsActs">
          {asks && (
            <button className="btn" disabled={checking} onClick={ask}>
              {checking ? <LoaderCircle className="turning" /> : <RefreshCw />}
              {t(checking ? 'mcp.checking' : 'mcp.checkOne')}
            </button>
          )}
          {r.localId && !listed && (
            <button className="btn" onClick={() => choose('edit')}>
              <Pencil />
              {t('mcp.edit')}
            </button>
          )}
          {r.localId && r.locked && (
            <button className="btn" onClick={() => choose('forget')}>
              <KeyRound />
              {t('mcp.deleteSavedKey')}
            </button>
          )}
          {r.localId && (
            <button className="btn" onClick={() => choose('remove')}>
              <Trash2 />
              {t('common.remove')}
            </button>
          )}
        </div>
      )}
      {isOwn(ctx.a, r) && (
        <label className="keepLine">
          <span>
            <b>{t('demand.useHere')}</b>
            <small>{t('mcp.useNote', { client: clientOf(r) })}</small>
          </span>
          <Toggle
            on={inUse(ctx.a, r)}
            label={t('demand.useHere')}
            disabled={ctx.working}
            flip={() => void ctx.send({ op: 'serverUse', key: r.key, used: !inUse(ctx.a, r) })}
          />
        </label>
      )}
      {r.enabled && !r.issue ? (
        <AddToMember ctx={ctx} kind="servers" name={r.name} />
      ) : (
        !r.issue && <EnableServer ctx={ctx} r={r} />
      )}
      <Facts
        rows={[
          [t('mcp.colPlace'), t(r.transport === 'http' ? 'mcp.place_online' : 'mcp.place_here')],
          [t('mcp.connection'), r.transport === 'http' ? 'Streamable HTTP' : 'stdio'],
          [t('mcp.commandName'), <code key="name">{r.name}</code>],
          [t('demand.colWay'), way && t(`demand.way_${way}`, { client: clientOf(r) })],
          [
            t('demand.why'),
            way === 'client' && onDemand(ctx.a) === 'all' && r.native && translateText(r.native, t),
          ],
          [
            t('mcp.website'),
            listed && (
              <a className="link" href={'https://' + listed.site} target="_blank" rel="noreferrer">
                {t('mcp.by', { by: listed.by })} <ExternalLink />
              </a>
            ),
          ],
        ]}
      />
      <ToolList r={r} checking={checking} />
      <section>
        <h3>{t('mcp.checksTitle')}</h3>
        <CheckList items={worstFirst(routeChecks(t, r, standing, state))} />
      </section>
      {usesFreehand(ctx.a) && loadsOnDemand(ctx.a) && <ServerCommands ctx={ctx} r={r} />}
      <InstallInClient ctx={ctx} r={r} />
    </DetailsPanel>
  )
}
