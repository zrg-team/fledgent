import type { Route } from '@fledgent/contracts'
import {
  ExternalLink,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plug,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { Facts } from '../../components/details/Facts'
import { Standing as StandingLine } from '../../components/details/Standing'
import { CheckList, worstFirst } from '../../components/shelf/CheckList'
import { useI18n } from '../../i18n/I18nProvider'
import { originLabel } from '../../lib/clients'
import { describe, presetOfRoute, serverTitle } from '../../lib/servers'
import type { ListState } from '../../lib/useAsk'
import type { Dialog } from './catalog'
import { routeChecks } from './checks'
import { ServerCommands } from './ServerCommands'
import { ServerMark } from './ServerMark'
import { canAsk, toneOf, type Standing } from './standing'
import { ToolList } from './ToolList'

/** Everything about one server of this agent, and what can be done with it. */
export function ServerPanel({
  ctx,
  r,
  standing,
  state,
  close,
  ask,
  toggle,
  choose,
}: {
  ctx: Ctx
  r: Route
  standing: Standing
  state?: ListState
  close: () => void
  ask: () => void
  toggle: (confirmed?: boolean) => void
  choose: (dialog: Dialog) => void
}) {
  const { t } = useI18n()
  const listed = presetOfRoute(r),
    checking = standing === 'checking',
    asks = canAsk(r, standing)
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
      <StandingLine tone={toneOf(standing)} word={t(`mcp.result_${standing}`)}>
        {t(`mcp.why_${standing}`, { name: ctx.a.name })}
      </StandingLine>
      {standing === 'approve' && r.projectFile && (
        <div className="riskBox">
          <b>
            <TriangleAlert />
            {t('mcp.riskTitle')}
          </b>
          <p>{t('mcp.reviewFile', { file: r.projectFile })}</p>
          <button className="btn" onClick={() => toggle(true)}>
            <Plug />
            {t('mcp.riskAccept')}
          </button>
        </div>
      )}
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
      <Facts
        rows={[
          [t('mcp.colPlace'), t(r.transport === 'http' ? 'mcp.place_online' : 'mcp.place_here')],
          [t('mcp.connection'), r.transport === 'http' ? 'Streamable HTTP' : 'stdio'],
          [t('mcp.commandName'), <code key="name">{r.name}</code>],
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
      <ServerCommands ctx={ctx} r={r} />
    </DetailsPanel>
  )
}
