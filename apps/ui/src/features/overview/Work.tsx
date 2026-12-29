import { clients, type Guides, type SyncLook } from '@fledgent/contracts'
import { Activity, ArrowUpRight } from 'lucide-react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { keyOf } from '../terminals/model'
import type { Shared } from './Board'
import { Clients } from './Clients'
import type { Run } from './model'
import { Quick } from './parts'
import { Results } from './Results'

/** Who gets what the project knows, what runs now, and what came of it. */
export function Work({ look, ...shared }: Shared & { guides?: Guides; look?: SyncLook }) {
  return (
    <>
      <Clients {...shared} look={look} />
      <Running {...shared} />
      <Results {...shared} />
    </>
  )
}

/** So many sessions are listed. Their page has all of them. */
const most = 6

/**
 * The names of the sessions that run now, and nothing that changes every second: it costs next to
 * nothing while nobody looks. A click opens the session, and the button opens the page about them.
 */
function Running({ ctx, whole: { runs }, port }: Shared) {
  const { t } = useI18n()
  const { go } = ctx
  const all = () => go('running')
  function open({ terminal, client, key }: Run) {
    if (terminal) return ctx.openTerminal(terminal)
    const other = ctx.outside.list.find((x) => x.client === client && x.key === key)
    if (other) return ctx.lookAt(other)
    // The list of other windows is only read on the page with the sessions.
    if (key) ctx.terminals.look({ kind: 'outside', name: keyOf({ client, key }) })
    go('agentTerminals')
  }
  return (
    <div className="node" data-move="running" {...port('running')}>
      <div className="nodeHead isQuiet whHead" data-anchor>
        <Activity />
        <strong>{t('app.page_running')}</strong>
        {!!runs?.length && <em>{runs.length}</em>}
        <Quick
          icon={ArrowUpRight}
          name={t('overview.open')}
          tip={t('overview.openPage', { page: t('app.page_running') })}
          act={all}
        />
      </div>
      <div className="whRuns">
        {!runs?.length && <small>{t(runs ? 'overview.quiet' : 'common.reading')}</small>}
        {runs?.slice(0, most).map((r) => (
          <button
            key={r.id}
            type="button"
            className="whRun"
            data-state={r.state}
            onClick={() => open(r)}
          >
            <Logo index={clients.indexOf(r.client)} />
            <span className="cut">{r.title ?? t('running.untitled')}</span>
            <em>{t(`running.state_${r.state}`)}</em>
          </button>
        ))}
        {runs && runs.length > most && (
          <button type="button" className="whRun isMore" onClick={all}>
            {t('running.more', { count: runs.length - most })}
          </button>
        )}
      </div>
    </div>
  )
}
