import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeftToLine,
  ArrowRightFromLine,
  ArrowUpToLine,
  ChevronRight,
  FileQuestion,
  Link2,
  ListChecks,
  ListTree,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import { Canvas } from '../../components/canvas/Canvas'
import { useBoard, usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { statusIcon, statusName } from './Columns'
import { ClientIcon, owner, TaskRunRow, type Actions } from './Editor'
import { LinkTaskButton } from './LinkTask'
import { PriorityIcon, tagTint } from './Labels'
import {
  childTasks,
  columnOf,
  numberedRuns,
  taskId,
  taskLinks,
  type Relation,
  type Task,
} from './model'
import { dialog, resolve, status, type Work } from './work'

const groups = {
  parent: ['tasks.parentTask', ArrowUpToLine],
  children: ['tasks.childTasks', ListTree],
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
    return {
      ...groups,
      parent: task.parent ? [tasks.get(task.parent) ?? task.parent] : [],
      children: childTasks(tasks.items, task.name),
    }
  }, [task, tasks.items])
  // Only a change in the connected groups needs rewiring. The shared canvas observes card sizes.
  const port = usePorts(
    board,
    details ? 'task' : '',
    !!links.parent.length,
    !!links.children.length,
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
  const connections = (kind: keyof typeof groups) => {
    const rows = links[kind]
    const count = rows.length
    if (!count) return null
    const [label, icon] = groups[kind]
    const incoming = kind === 'needs' || kind === 'parent'
    return (
      <section className="node" data-move={kind} {...port(kind, incoming ? 'task' : '')}>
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
  const parent = connections('parent'),
    children = connections('children'),
    needs = connections('needs'),
    related = connections('related'),
    next = connections('blocks')
  const out = [
    children && 'children',
    related && 'related',
    next && 'blocks',
    runs.length > 0 && 'runs',
  ]
    .filter(Boolean)
    .join(' ')
  const working = useMemo(
    () => runs.some(({ r }) => status(resolve(w.sources, r)) === 'working'),
    [runs, w.sources],
  )
  const taskCard = (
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
              <progress aria-label={t('tasks.checklist')} value={completed} max={task.checks.length} />
            </span>
          )}
        </span>
      </button>
      {!details && (
        <div className="ftBetween ftMapActions">
          <LinkTaskButton w={w} t={task} />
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
  )
  const runCard = runs.length > 0 && (
    <section className="node" data-move="runs" {...port('runs')}>
      <Branch
        label={t('tasks.runs')}
        icon={SquareTerminal}
        count={runs.length}
        row={(i) => {
          const { r, number } = runs[i]
          return <TaskRunRow key={r.id} w={w} t={task} r={r} number={number} actions={actions} map />
        }}
      />
    </section>
  )
  const family = !!(parent || children)
  const dense = family || (!!related && runs.length > 0) || runs.length > 1
  return (
    <Canvas
      board={board}
      name={dense ? 'ftGraph ftDenseMap' : 'ftGraph'}
      label={t('tasks.Map')}
      flow={(link) => (working && link.target === 'runs' ? 'on' : undefined)}
    >
      {family ? (
        <>
          <div className="ftFamilySide ftFamilyLeft">
            {needs}
            {related}
          </div>
          <div className="ftFamilyCenter">
            {parent}
            {taskCard}
            {children}
          </div>
          <div className="ftFamilySide">
            {next}
            {runCard}
          </div>
        </>
      ) : (
        <>
          {needs}
          {taskCard}
          {next}
          {related}
          {runCard}
        </>
      )}
    </Canvas>
  )
}
