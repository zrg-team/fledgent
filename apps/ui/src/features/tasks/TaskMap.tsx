import { useMemo } from 'react'
import {
  ArrowLeftToLine,
  ArrowRightFromLine,
  ArrowUpToLine,
  FileQuestion,
  Link2,
  ListTree,
  SquareTerminal,
} from 'lucide-react'
import { Canvas } from '../../components/canvas/Canvas'
import { useBoard, usePorts } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { TaskRunRow, type Actions } from './Editor'
import { Linked } from './Linked'
import { LinkTaskButton } from './LinkTask'
import { Branch, TaskFace, TaskRow } from './MapParts'
import {
  childTasks,
  numberedRuns,
  taskLinks,
  unlinkRun,
  unlinkTasks,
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
  const unlink = (kind: keyof typeof groups, name: string, x?: Task) =>
    actions.unlink(unlinkTasks(task, name, x, kind === 'parent' || kind === 'children'))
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
            const found = typeof x === 'string' ? undefined : x
            const name = typeof x === 'string' ? x : x.name
            return (
              <Linked
                key={name}
                label={t(
                  kind === 'parent'
                    ? 'tasks.unlinkParent'
                    : kind === 'children'
                      ? 'tasks.unlinkChild'
                      : 'tasks.removeLink',
                )}
                unlink={() => unlink(kind, name, found)}
              >
                {found ? (
                  <TaskRow w={w} task={found} open={() => focus(name)} />
                ) : (
                  <div className="nodeRow ftMissing">
                    <FileQuestion />
                    <span>
                      <b>{name}</b>
                      <small>{t('tasks.fileUnavailable')}</small>
                    </span>
                  </div>
                )}
              </Linked>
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
  const out = [children && 'children', related && 'related', next && 'blocks', runs.length > 0 && 'runs']
    .filter(Boolean)
    .join(' ')
  const working = useMemo(
    () => runs.some(({ r }) => status(resolve(w.sources, r)) === 'working'),
    [runs, w.sources],
  )
  const taskCard = (
    <div className="node main ftMapFocus" data-move="task" {...port('task', out)}>
      <TaskFace
        w={w}
        task={task}
        expanded={details}
        open={() => actions.pick(details ? '' : task.name)}
      />
      {!details && (
        <div className="ftBetween ftMapActions">
          <LinkTaskButton w={w} t={task} />
          <button className="ftText" onClick={() => dialog({ id: w.id, view: 'link', task: task.name })}>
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
          return (
            <Linked
              key={r.id}
              label={t('tasks.unlinkRun')}
              unlink={() => actions.unlink(unlinkRun(task, r))}
            >
              <TaskRunRow w={w} t={task} r={r} number={number} actions={actions} map />
            </Linked>
          )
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
