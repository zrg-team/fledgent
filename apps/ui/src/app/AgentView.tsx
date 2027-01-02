import { memo, useState, type ReactNode, type Ref } from 'react'
import { Grown } from '../features/grown/Grown'
import { Overview } from '../features/overview/Overview'
import { Preview } from '../features/preview/Preview'
import { FolderGone } from '../features/projects/FolderGone'
import { runningIn } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import type { LiveState } from '../lib/useLive'
import { AgentActions, ProjectPicker } from './AgentHeader'
import { AgentTabs } from './AgentTabs'
import { part } from '../lib/part'
import { modeFor } from './modes'
import { panelId, tabId, tabOf } from './tabs'
import type { AgentPage, Ctx } from './context'
import { DetailsFrame } from '../components/details/Beside'
import { BarPlace } from '../components/PageBar'
import { useApprovals } from '../features/team/approvals'
import { useNews } from './useNews'
import { ScreenFrame } from './ScreenFrame'
import type { FramedPage } from './screens'
import { ViewBar } from './ViewBar'

const AgentTerminals = part(
  () => import('../features/terminals/AgentTerminals').then((m) => m.AgentTerminals),
  'agentTerminals',
)
const Running = part(() => import('../features/running/Running').then((m) => m.Running), 'running')
const Team = part(() => import('../features/team/Team').then((m) => m.Team), 'team')
const Tasks = part(() => import('../features/tasks/Tasks').then((m) => m.Tasks), 'tasks')
const Freehand = part(() => import('../features/freehand/Freehand').then((m) => m.Freehand), 'free')
const Messages = part(() => import('../features/messages/Messages').then((m) => m.Messages), 'messages')
const Files = part(() => import('../features/files/Files').then((m) => m.Files), 'files')
const AgentMemory = part(
  () => import('../features/memory/AgentMemory').then((m) => m.AgentMemory),
  'memory',
)

/** The page of the chosen tab. */
const Shown = memo(function Shown({
  page,
  mapKey,
  live,
  ctx,
  ref,
}: Pick<Props, 'page' | 'mapKey' | 'live' | 'ctx' | 'ref'>) {
  const mode = modeFor(ctx.a),
    Own = mode.pages?.[page]
  if (Own) return <Own key={ctx.a.id} ctx={ctx} page={page} mode={mode} />
  if (page === 'home')
    return <Overview key={mapKey} initial={ctx.focusSkill ?? ''} ctx={ctx} now={live} />
  if (page === 'agentTerminals') return <AgentTerminals ctx={ctx} />
  if (page === 'team') return <Team key={ctx.a.id} ctx={ctx} />
  if (page === 'tasks') return <Tasks key={ctx.a.id} ctx={ctx} sessions={live.live?.sessions} />
  if (page === 'running') return <Running ctx={ctx} now={live} />
  if (page === 'results') return <Preview ctx={ctx} />
  if (page === 'files') return <Files ctx={ctx} />
  if (page === 'memory') return <AgentMemory ctx={ctx} />
  if (page === 'grown') return <Grown ctx={ctx} />
  if (page === 'free') return <Freehand ctx={ctx} />
  if (page === 'messages') return <Messages key={ctx.a.id} ctx={ctx} />
  return <ScreenFrame ref={ref} ctx={ctx} page={page as FramedPage} />
})

type Props = {
  live: LiveState
  ctx: Ctx
  page: AgentPage
  /** Where the user is on the way to. The tab answers at once, and a large page takes a moment. */
  aim: AgentPage
  /** Changes when the map has to start again from its first view. */
  mapKey: number
  showMap: () => void
  /** Shows the same page of another agent. */
  swapTo: (id: string) => void
  add: () => void
  error: ReactNode
  ref: Ref<HTMLElement>
}

/** One agent: its name, its tabs and the page of the chosen tab. */
export function AgentView({ live, ctx, page, aim, mapKey, showMap, swapTo, add, error, ref }: Props) {
  const { t } = useI18n()
  const { a, go } = ctx
  const [place, setPlace] = useState<HTMLElement | null>(null)
  useNews(a.id, live.live, page === 'running' || page === 'costs' ? page : '', ctx.readAgain)
  const tab = tabOf(page)
  const openTab = (next: AgentPage) => (next === 'home' ? showMap() : go(next))
  const approvals = useApprovals(
    ctx.terminals.list.some((x) => x.member && x.agent === a.id && !x.ended && !x.run),
  )
  return (
    <BarPlace value={place}>
      <header className="agentHead">
        <ProjectPicker ctx={ctx} swapTo={swapTo} add={add} />
        <div className="tabSpace">
          <AgentTabs
            a={a}
            approvals={approvals.filter((x) => x.agent === a.id).length}
            live={live.live}
            sessions={runningIn(ctx, page === 'agentTerminals', live.live)}
            chosen={tabOf(aim)}
            choose={openTab}
          />
        </div>
        <AgentActions ctx={ctx} page={aim} />
      </header>
      <DetailsFrame>
        <ViewBar page={page} back={() => openTab(tab ?? 'home')} place={setPlace} />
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
          <Shown page={page} mapKey={mapKey} live={live} ctx={ctx} ref={ref} />
        </div>
      </DetailsFrame>
    </BarPlace>
  )
}
