import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeftToLine,
  ArrowRightFromLine,
  ChevronRight,
  FileQuestion,
  Link2,
  ListChecks,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import { Canvas } from '../../components/canvas/Canvas'
import { useBoard, usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { ClientIcon, LinkTaskButton, owner, TaskRunRow, type Actions } from './Editor'
import { PriorityIcon, tagTint } from './Labels'
import { columnOf, numberedRuns, taskId, taskLinks, type Relation, type Task } from './model'
import { dialog, resolve, status, type Work } from './work'

const groups = {
  needs: ['tasks.prerequisites', ArrowLeftToLine],
  blocks: ['tasks.upNext', ArrowRightFromLine],
  related: ['tasks.related', Link2],
} as const

// Keep a busy session or a large backlog from pushing the selected task off screen.
function Branch({
  icon: Icon,
  label,
  count,
  row,
}: {
  icon: LucideIcon
  label: string
  count: number
  row: (index: number) => ReactNode
}) {
  const { t } = useI18n()
  const [expanded, expand] = useState(false)
  return (
    <>
      <div className="nodeHead">
        <Icon />
        <strong>{label}</strong>
        <em>{count}</em>
      </div>
      {Array.from({ length: expanded ? count : Math.min(3, count) }, (_, i) => row(i))}
      {count > 3 && (
        <button
          className="nodeRow ftMapMore"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? t('terminals.less') : t('common.showMore')}
        </button>
      )}
    </>
  )
}

export function TaskMap({
  w,
  task,
  actions,
  focus,
  details,
}: {
  w: Work
  task: Task
  actions: Actions
  focus: (name: string) => void
  details: boolean
}) {
  const { t } = useI18n()
  const { tasks } = w
  const board = useBoard('tasks/' + w.id + '/' + task.name)
  const links = useMemo(() => {
    const { edges, missing } = taskLinks(task, tasks.items)
    const groups: Record<Relation, (Task | string)[]> = { needs: [], blocks: [], related: [] }
    for (const { kind, x } of edges) groups[kind].push(x)
    const needed = new Set(task.needs)
    for (const name of missing) groups[needed.has(name) ? 'needs' : 'related'].push(name)
    return { edges, ...groups }
  }, [task, tasks.items])
  // Only a change in the connected groups needs rewiring. The shared canvas observes card sizes.
  const port = usePorts(
    board,
    details ? 'task' : '',
    !!links.needs.length,
    !!links.blocks.length,
    !!links.related.length,
    !!task.runs.length,
  )
  const runs = useMemo(() => numberedRuns(task.runs), [task.runs])
  const column = columnOf(tasks.columns, task.state)
  const Icon = statusIcon(column)
  const assignees = task.owners.map((id) => owner(id, t)).join(', ')
  const completed = task.checks.filter((x) => x.ok).length
  const connections = (kind: Relation) => {
    const rows = links[kind]
    const count = rows.length
    if (!count) return null
    const [label, icon] = groups[kind]
    return (
      <section className="node" data-move={kind} {...port(kind, kind === 'needs' ? 'task' : '')}>
        <Branch
          icon={icon}
          label={t(label)}
          count={count}
          row={(i) => {
            const x = rows[i]
            if (typeof x === 'string') {
              const name = x
              return (
                <div key={name} className="nodeRow ftMissing">
                  <FileQuestion />
                  <span>
                    <b>{name}</b>
                    <small>{t('tasks.fileUnavailable')}</small>
                  </span>
                </div>
              )
            }
            const col = columnOf(tasks.columns, x.state),
              State = statusIcon(col)
            return (
              <button
                key={x.name}
                className="nodeRow ftMapTask"
                data-stage={col.stage}
                onClick={() => focus(x.name)}
              >
                <State />
                <span>
                  <b title={x.title}>{x.title}</b>
                  <small>
                    #{taskId(x.name)} · {statusName(col, t)}
                  </small>
                </span>
                <ChevronRight />
              </button>
            )
          }}
        />
      </section>
    )
  }
  const related = connections('related'),
    next = connections('blocks')
  const out = [related && 'related', next && 'blocks', runs.length > 0 && 'runs']
    .filter(Boolean)
    .join(' ')
  const working = useMemo(
    () => runs.some(({ r }) => status(resolve(w.sources, r)) === 'working'),
    [runs, w.sources],
  )
  return (
    <Canvas
      board={board}
      name={(related && runs.length) || runs.length > 1 ? 'ftGraph ftDenseMap' : 'ftGraph'}
      label={t('tasks.Map')}
      flow={(link) => (working && link.target === 'runs' ? 'on' : undefined)}
    >
      {connections('needs')}
      <div className="node main ftMapFocus" data-move="task" {...port('task', out)}>
        <button
          className="ftMapTitle"
          aria-expanded={details}
          onClick={() => actions.pick(details ? '' : task.name)}
        >
          <span className="ftBetween">
            <span className="ftMapStatus" data-stage={column.stage}>
              <Icon />
              <span className="cut">{statusName(column, t)}</span>
            </span>
            <small>
              #{taskId(task.name)} <PriorityIcon value={task.priority} />
            </small>
          </span>
          <b title={task.title}>{task.title}</b>
          {task.tags.length > 0 && (
            <span className="ftTags">
              {task.tags.slice(0, 3).map((tag) => (
                <span className="ftTag" key={tag} {...tagTint(w, tag)}>
                  {tag}
                </span>
              ))}
              {task.tags.length > 3 && <small>+{task.tags.length - 3}</small>}
            </span>
          )}
          <span className="ftBetween ftMapMeta">
            <span className="ftAssigned" title={assignees}>
              <ClientIcon id={task.owners[0] ?? 'Unassigned'} />
              <span className="cut">{assignees || t('tasks.unassigned')}</span>
            </span>
            {task.checks.length > 0 && (
              <span>
                <ListChecks /> {completed}/{task.checks.length}
                <progress
                  aria-label={t('tasks.checklist')}
                  value={completed}
                  max={task.checks.length}
                />
              </span>
            )}
          </span>
        </button>
        {!details && (
          <div className="ftBetween ftMapActions">
            <LinkTaskButton w={w} t={task} edges={links.edges} />
            <button
              className="ftText"
              onClick={() => dialog({ id: w.id, view: 'link', task: task.name })}
            >
              <Link2 />
              {t('tasks.linkRun')}
            </button>
          </div>
        )}
      </div>
      {next}
      {related}
      {runs.length > 0 && (
        <section className="node" data-move="runs" {...port('runs')}>
          <Branch
            label={t('tasks.runs')}
            icon={SquareTerminal}
            count={runs.length}
            row={(i) => {
              const { r, number } = runs[i]
              return (
                <TaskRunRow key={r.id} w={w} t={task} r={r} number={number} actions={actions} map />
              )
            }}
          />
        </section>
      )}
    </Canvas>
  )
}
