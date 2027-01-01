import { clients, type Guides, type SyncLook } from '@fledgent/contracts'
import { Activity, ArrowUpRight, Container } from 'lucide-react'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { runs as isOn } from '../running/runs'
import { useContainers } from '../running/useContainers'
import { showLive } from '../terminals/seen'
import type { Shared } from './Board'
import { Clients } from './Clients'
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
const Running = memo(function Running({ ctx, whole: { runs }, port }: Shared) {
  const { t } = useI18n()
  const { go } = ctx
  const all = () => go('running')
  const boxes = useContainers(ctx.a.id, false).seen?.containers.filter(isOn).length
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
        {!runs?.length && !boxes && <small>{t(runs ? 'overview.quiet' : 'common.reading')}</small>}
        {runs?.slice(0, most).map((r) => (
          <button
            key={r.id}
            type="button"
            className="whRun"
            data-state={r.state}
            onClick={() => showLive(ctx, r)}
          >
            <Logo index={clients.indexOf(r.client)} />
            <span className="cut">{r.title ?? t('running.untitled')}</span>
            <em>{t(`running.state_${r.state}`)}</em>
          </button>
        ))}
        {!!boxes && (
          <button type="button" className="whRun" data-state="working" onClick={all}>
            <Container />
            <span className="cut">{t('containers.count', { count: boxes })}</span>
            <em>{t('containers.state_running')}</em>
          </button>
        )}
        {runs && runs.length > most && (
          <button type="button" className="whRun isMore" onClick={all}>
            {t('running.more', { count: runs.length - most })}
          </button>
        )}
      </div>
    </div>
  )
})
