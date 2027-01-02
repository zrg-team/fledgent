import {
  Blocks,
  Brain,
  ChartNoAxesCombined,
  ChartNoAxesColumn,
  ChevronRight,
  HardDrive,
  LayoutGrid,
  PanelLeft,
  Plus,
  Search,
  Settings,
  SquareTerminal,
  X,
  type LucideIcon,
} from 'lucide-react'
import { memo, useMemo } from 'react'
import type { Progress } from '@fledgent/contracts'
import { Notices } from '../features/notices/Notices'
import type { useController } from './useController'
import { Brand } from '../components/Brand'
import { Signal } from '../components/Signal'
import { AgentAvatar } from '../features/agents/AgentAvatars'
import type { BitScene } from './bitScene'
import { countOf } from '../features/terminals/model'
import { signOf } from '../features/terminals/own'
import { useI18n } from '../i18n/I18nProvider'
import { fetchKept } from '../lib/kept/kept'
import { warm } from '../lib/part'
import { keyName } from '../lib/keys'
import { demo, standalone } from '../services/api'
import { isMain, type MainPage } from './context'
import { useSidePanel } from './useSidePanel'

/** The main menu and all agents. It stays on every page, in full or as icons only. */
export const SidePanel = memo(function SidePanel({
  app,
  works,
  scene,
}: {
  app: ReturnType<typeof useController>
  works: Progress[]
  scene: BitScene
}) {
  const { page, aim, ctx, notices, follow, listed } = app
  const { terminals, outside, go, db } = ctx
  const { t } = useI18n()
  const { collapsed, toggle } = useSidePanel(!isMain(page))
  const { list, fresh } = terminals
  const running = list.filter((x) => !x.ended).length,
    waiting = countOf(list, 'waiting')
  // What needs the user comes first, then what has finished, then what runs.
  const count = waiting
    ? { tone: 'ask', n: waiting, title: t('terminals.count_waiting', { count: waiting }) }
    : fresh.size
      ? { tone: 'done', n: fresh.size, title: t('terminals.count_idle', { count: fresh.size }) }
      : running > 0
        ? { n: running, title: t('terminals.running', { count: running }) }
        : undefined
  const signs = useMemo(
    () => Object.fromEntries(listed.map((a) => [a.id, signOf(a.id, list, outside.list)])),
    [listed, list, outside.list],
  )
  const item = (id: MainPage, icon: LucideIcon, count?: Count) => (
    <Item
      icon={icon}
      label={t(`app.page_${id}`)}
      tip={collapsed}
      current={aim.page === id}
      count={count}
      near={() => warm(id)}
      open={() => go(id)}
    />
  )
  const searchLabel = t('app.search')
  return (
    <nav className="sidePanel" data-collapsed={collapsed} aria-label={t('app.mainMenu')}>
      <div className="sideBrand" data-tauri-drag-region="">
        <Brand scene={scene} />
        <b>Fledgent</b>
        {toggle && (
          <button
            className="iconBtn small"
            aria-expanded="true"
            aria-label={t('app.collapseMenu')}
            data-tip={t('app.collapseMenu') + ' · ' + keyName('B')}
            onClick={toggle}
          >
            <PanelLeft />
          </button>
        )}
      </div>
      {toggle && (
        <button
          className="sideToggle"
          aria-label={t('app.expandMenu')}
          data-tip={t('app.expandMenu') + ' · ' + keyName('B')}
          data-side="right"
          onClick={toggle}
        >
          <ChevronRight />
        </button>
      )}
      <button
        className="sideSearch"
        aria-label={searchLabel}
        aria-haspopup="dialog"
        data-tip={collapsed ? searchLabel + ' · ' + keyName('K') : undefined}
        data-side="right"
        onClick={() => app.setSearching(true)}
      >
        <Search />
        <span>{searchLabel}</span>
        <kbd>{keyName('K')}</kbd>
      </button>
      <div className="sideList">
        {item('projects', LayoutGrid)}
        {item('terminals', SquareTerminal, count)}
        {item('machineMemory', Brain)}
        {item('apps', Blocks)}
        {item('machineProductivity', ChartNoAxesCombined)}
        {item('machineCosts', ChartNoAxesColumn)}
        {item('machineStorage', HardDrive)}
      </div>
      {(listed.length > 0 || !app.ready) && (
        <>
          <div className="sideTitle">
            <span>{t('app.agents')}</span>
            <button
              className="iconBtn small"
              aria-label={t('app.addAgent')}
              data-tip={t('app.addAgent')}
              onClick={app.startAdding}
            >
              <Plus />
            </button>
          </div>
          <div className="sideList sideAgents">
            {!listed.length &&
              [0, 1, 2].map((i) => (
                <span className="sideItem noItem" key={i}>
                  <i className="bone" />
                  <i className="bone" />
                </span>
              ))}
            {listed.map((a) => {
              const sign = signs[a.id]
              return (
                <button
                  key={a.id}
                  className="sideItem"
                  aria-current={!isMain(aim.page) && aim.agent === a.id ? 'page' : undefined}
                  aria-label={sign ? a.name + ' · ' + t(`terminals.mood_${sign}`) : a.name}
                  data-tip={collapsed ? a.name : undefined}
                  data-side="right"
                  title={collapsed ? undefined : a.root}
                  onPointerEnter={() => fetchKept(a.id)}
                  onClick={() => app.swapTo(a.id)}
                >
                  <AgentAvatar id={a.id} />
                  <span className="sideName">{a.name}</span>
                  {sign && <Signal state={sign} />}
                </button>
              )
            })}
          </div>
        </>
      )}
      <div className="sideList sideEnd">
        {standalone && <span className="sampleBadge">{t('common.sampleData')}</span>}
        {demo && !standalone && (
          <Item
            icon={X}
            label={t('app.exitSample')}
            tip={collapsed}
            current={false}
            open={() => {
              location.search = ''
            }}
          />
        )}
        <Notices {...{ db, works, notices, follow }} openRun={ctx.openTerminal} small={collapsed} />
        {item('appSettings', Settings)}
      </div>
    </nav>
  )
})

type Count = { n: number; tone?: string; title: string }

function Item({
  icon: Icon,
  label,
  tip,
  current,
  count,
  near,
  open,
}: {
  icon: LucideIcon
  label: string
  /** Shows the name beside the icon that is pointed at. */
  tip: boolean
  current: boolean
  count?: Count
  /** Somebody points at it. */
  near?: () => void
  open: () => void
}) {
  return (
    <button
      className="sideItem"
      aria-current={current ? 'page' : undefined}
      aria-label={count ? label + ' · ' + count.title : label}
      data-tip={tip ? label + (count ? ' · ' + count.title : '') : undefined}
      data-side="right"
      onPointerEnter={near}
      onClick={open}
    >
      <Icon />
      <span className="sideName">{label}</span>
      {count && (
        <em className="count" data-tone={count.tone} title={tip ? undefined : count.title}>
          {count.n}
        </em>
      )}
    </button>
  )
}
