import { ListChecks, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AppCtx, Ctx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { Notice } from '../../components/Notice'
import { PageBar } from '../../components/PageBar'
import { Filters } from '../../components/shelf/Filters'
import { ToolButton } from '../../components/shelf/ToolRow'
import { useI18n } from '../../i18n/I18nProvider'
import { useTaskLocation } from '../tasks/location'
import { TaskSetup } from '../tasks/TaskSetup'
import { Signals } from './Insights'
import { Compare } from './Compare'
import { Evidence, type Selection } from './Evidence'
import { Overview } from './Overview'
import { activity, compare, type Breakdown } from './outcomes'
import { useOutcomes } from './useOutcomes'
import './productivity.css'

export function AgentProductivity({ ctx }: { ctx: Ctx }) {
  return <Productivity ctx={ctx} project={ctx.a.id} />
}

export function Productivity({ ctx, project }: { ctx: AppCtx; project?: string }) {
  const { t } = useI18n()
  const projects = useMemo(() => new Map(ctx.db.agents.map((a) => [a.id, a.name])), [ctx.db.agents])
  const [place, scope] = useState('')
  const selected = project ?? (projects.has(place) ? place : '')
  const [days, setDays] = useState(0)
  const [mode, switchMode] = useState<'signals' | 'tasks'>('signals')
  const [setup, configure] = useState(false)
  const views = useMemo(
    () => ctx.db.agents.filter((a) => !selected || a.id === selected),
    [ctx.db.agents, selected, ctx.today],
  )
  const location = useTaskLocation(views.length === 1 ? views[0].id : undefined)
  const { report: loaded, reload } = useOutcomes(
    views.map((a) => a.id),
    mode === 'tasks' && location?.mode !== 'off',
  )
  const off = location?.mode === 'off' || (!!loaded && !loaded.enabled && !loaded.unread.length)
  const report = mode === 'tasks' ? loaded : undefined
  const [by, group] = useState<Breakdown>('client')
  const [selection, show] = useState<Selection>()
  const comparison = useMemo(() => compare(report?.rows ?? [], by, days), [report, by, days, ctx.today])
  const chart = useMemo(() => activity(report?.rows ?? [], days || 14), [report, days, ctx.today])
  const tools = (
    <>
      {!project && projects.size > 1 && (
        <select
          aria-label={t('common.agent')}
          value={selected}
          onChange={(e) => {
            scope(e.target.value)
            switchMode('signals')
            show(undefined)
            if (by === 'project') group('client')
          }}
        >
          <option value="">{t('app.allProjects')}</option>
          {[...projects].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
      <Filters
        label={t('productivity.period')}
        items={[7, 14, 30, 0].map((id) => ({
          id,
          name: id ? t('productivity.days', { count: id }) : t('productivity.allTime'),
        }))}
        chosen={days}
        choose={(n) => {
          setDays(n)
          show(undefined)
        }}
      />
      {mode === 'tasks' && (
        <ToolButton
          icon={RefreshCw}
          quiet
          busy={!report}
          name={t('productivity.refresh')}
          onClick={() => {
            show(undefined)
            reload()
          }}
        />
      )}
    </>
  )
  return (
    <div className="page prod">
      {project ? (
        <PageBar>{tools}</PageBar>
      ) : (
        <Heading title={t('app.page_machineProductivity')}>
          <div className="flex prodTools">{tools}</div>
        </Heading>
      )}
      <div className="prodCompareHead prodModes" data-off={off}>
        <Filters
          label={t('app.page_productivity')}
          chosen={mode}
          items={[
            { id: 'signals', name: t('productivity.insights') },
            { id: 'tasks', name: off ? t('tasks.tasksIsOff') : t('productivity.outcomes') },
          ]}
          choose={(id) => {
            show(undefined)
            if (id === 'tasks' && off && views.length === 1) configure(true)
            else switchMode(id)
          }}
        />
        {mode === 'tasks' && views.length > 1 && report && !!report.enabled && (
          <small>{t('productivity.boards', { count: report.enabled, total: views.length })}</small>
        )}
        {off && views.length === 1 && (
          <button className="link" onClick={() => configure(true)}>
            {t('tasks.turnOn')}
          </button>
        )}
        {setup && views.length === 1 && (
          <TaskSetup
            id={views[0].id}
            close={() => configure(false)}
            done={() => {
              reload()
              switchMode('tasks')
            }}
          />
        )}
      </div>
      {mode === 'tasks' && !!report?.unread.length && (
        <Notice kind="warn">
          {t('productivity.incomplete', {
            projects: report.unread.map((id) => projects.get(id)).join(', '),
          })}
        </Notice>
      )}
      {mode === 'signals' ? (
        <Signals key={selected} projects={views} days={days} today={ctx.today} />
      ) : (
        <>
          {!report || !comparison.sum.total ? (
            <div className="card blank">
              <ListChecks />
              <h2>
                {t(
                  !report
                    ? 'tasks.readingTasks'
                    : report.enabled
                      ? 'productivity.noTasks'
                      : report.unread.length
                        ? 'tasks.readError'
                        : 'productivity.noBoards',
                )}
              </h2>
              {!!report?.enabled && days > 0 && (
                <button className="link" onClick={() => setDays(0)}>
                  {t('productivity.allTime')}
                </button>
              )}
              {off && (
                <button className="link" onClick={() => switchMode('signals')}>
                  {t('productivity.insights')}
                </button>
              )}
              {report && selected && !!report.enabled && !report.unread.length && (
                <button className="link" onClick={() => ctx.openTasks(selected, '')}>
                  {t('app.page_tasks')}
                </button>
              )}
            </div>
          ) : (
            <>
              <Overview comparison={comparison} chart={chart} show={show} />
              <Compare
                comparison={comparison}
                projects={projects}
                singleProject={!!selected}
                by={by}
                choose={(id) => {
                  group(id)
                  show(undefined)
                }}
                show={show}
                active={selection?.rows}
              />
              {selection && (
                <Evidence
                  key={selection.title + selection.slice}
                  ctx={ctx}
                  selection={selection}
                  close={() => show(undefined)}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
