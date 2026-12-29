import { useState, type ReactNode, type Ref } from 'react'
import { clients } from '@fledgent/contracts'
import { Freehand } from '../features/freehand/Freehand'
import { Grown } from '../features/grown/Grown'
import { AgentMap } from '../features/map/AgentMap'
import { Preview } from '../features/preview/Preview'
import { FolderGone } from '../features/projects/FolderGone'
import { Running } from '../features/running/Running'
import { AgentTerminals } from '../features/terminals/AgentTerminals'
import { runningIn } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import type { LiveState } from '../lib/useLive'
import { AgentHeader } from './AgentHeader'
import { AgentTabs } from './AgentTabs'
import { part } from '../lib/part'
import { panelId, tabId, tabOf } from './tabs'
import type { AgentPage, Ctx } from './context'
import { DetailsFrame } from '../components/details/Beside'
import { BarPlace } from '../components/PageBar'
import { useNews } from './useNews'
import { ScreenFrame } from './ScreenFrame'
import { ViewBar } from './ViewBar'

const AgentMemory = part(() => import('../features/memory/AgentMemory').then((m) => m.AgentMemory))

/** One agent: its name, its tabs and the page of the chosen tab. */
export function AgentView({
  live,
  ctx,
  page,
  mapKey,
  showMap,
  swapTo,
  add,
  error,
  ref,
}: {
  live: LiveState
  ctx: Ctx
  page: AgentPage
  /** Changes when the map has to start again from its first view. */
  mapKey: number
  showMap: () => void
  /** Shows the same page of another agent. */
  swapTo: (id: string) => void
  add: () => void
  error: ReactNode
  ref: Ref<HTMLElement>
}) {
  const { t } = useI18n()
  const { a, go } = ctx
  const [place, setPlace] = useState<HTMLElement | null>(null)
  useNews(a.id, live.live, page === 'running' || page === 'costs' ? page : '', ctx.readAgain)
  const tab = tabOf(page)
  return (
    <BarPlace value={place}>
      <AgentHeader ctx={ctx} page={page} swapTo={swapTo} add={add} />
      <AgentTabs
        a={a}
        live={live.live}
        sessions={runningIn(ctx, page === 'agentTerminals', live.live)}
        chosen={tab}
        choose={(next) => (next === 'home' ? showMap() : go(next))}
      />
      <DetailsFrame>
        <ViewBar page={page} back={showMap} place={setPlace} />
        {a.folderGone && <FolderGone ctx={ctx} />}
        <div
          className="world"
          key={a.id}
          role={tab ? 'tabpanel' : 'region'}
          id={panelId}
          aria-labelledby={tab && tabId(tab)}
        >
          {error && <div className="graphError">{error}</div>}
          {page === 'home' && a.settings.enabled && !a.running && (
            <button className="graphWarning" onClick={() => go('settings')}>
              {t('app.workerWaiting')}
            </button>
          )}
          {page === 'home' &&
            clients.some((c) => ['modified', 'stale'].includes(a.profiles[c].state)) && (
              <button className="graphWarning" onClick={() => go('settings')}>
                {t('app.profileOutOfSync')}
              </button>
            )}
          {page === 'home' ? (
            <AgentMap key={mapKey} initial={ctx.focusSkill ?? ''} ctx={ctx} />
          ) : page === 'agentTerminals' ? (
            <AgentTerminals ctx={ctx} />
          ) : page === 'running' ? (
            <Running ctx={ctx} now={live} />
          ) : page === 'results' ? (
            <Preview ctx={ctx} />
          ) : page === 'memory' ? (
            <AgentMemory ctx={ctx} />
          ) : page === 'grown' ? (
            <Grown ctx={ctx} />
          ) : page === 'free' ? (
            <Freehand ctx={ctx} />
          ) : (
            <ScreenFrame ref={ref} ctx={ctx} page={page} />
          )}
        </div>
      </DetailsFrame>
    </BarPlace>
  )
}
