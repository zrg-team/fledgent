import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  Columns3,
  Copy,
  FileCheck,
  FileCode,
  FileText,
  FolderOpen,
  List,
  ListChecks,
  ListFilter,
  ListPlus,
  ListTree,
  CornerDownRight,
  LockKeyhole,
  Network,
  Play,
  Plus,
  RotateCcw,
  Search,
  SquareTerminal,
  X,
} from 'lucide-react'
import type { LiveSession } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Terminals } from '../terminals/Terminals'
import { useOwn } from '../terminals/own'
import { keyOf } from '../terminals/model'
import { TaskResults } from './TaskResults'
import { reply, TaskQuestions } from './TaskQuestions'
import { openSessions, questionIndex, reviewIndex, type Pending } from './taskSessions'
import { changeStatus } from './changeStatus'
import { useBoardDrag } from './useBoardDrag'
import { PriorityIcon, tagTint } from './Labels'
import { ColumnButton, statusIcon, statusName } from './Columns'
import {
  blank,
  boardFile,
  cardOrder,
  childTasks,
  moveColumn,
  completed,
  columnOf,
  unplaced,
  taskId,
  taskMarkdown,
  type Edit,
  type Source,
  type Task,
} from './model'
import { dialog, resolve, status, useWork, working, type Work } from './work'
import {
  Assignees,
  Checklist,
  Connections,
  NewTask,
  owner,
  Properties,
  TaskFile,
  TaskPath,
  TextFields,
  type Actions,
  type Change,
} from './Editor'
import { FileProblem } from './FileProblem'
import { TaskMap } from './TaskMap'
import { WholeMap } from './WholeMap'
import { ChildTasks, ParentTask } from './TaskFamily'
import { inProject } from './location'
import { nextTaskName, taskPath } from './store'

const views = [
  ['Board', Columns3],
  ['List', List],
  ['Map', Network],
  ['Manage', SquareTerminal],
] as const
const filters = ['all', 'ready', 'review', 'blocked', 'waiting', 'session', 'high', 'modified'] as const
const done = (t: Task) => t.checks.filter((c) => c.ok).length
function Viewer({ ctx, source }: { ctx: Ctx; source: Source }) {
  const own = useOwn(ctx)
  const { terminal, stored, outside } = source
  const session = terminal?.id
  useEffect(() => {
    ctx.terminals.watch(session)
    return () => ctx.terminals.watch(undefined)
  }, [session])
  const filtered: Ctx = {
    ...own,
    terminals: {
      ...own.terminals,
      list: terminal ? [terminal] : [],
      view: 'one',
      chosen: session,
      spot: stored
        ? { kind: 'stored', session: stored, agent: ctx.a.id }
        : outside
          ? { kind: 'outside', name: keyOf(outside) }
          : undefined,
    },
  }
  return (
    <div className="tmMain">
      <Terminals ctx={filtered} agent={ctx.a.id} embedded />
    </div>
  )
}
function TaskCard({
  t,
  w,
  pick,
  change,
  addChild,
  review,
  pending,
  selected,
  list = false,
}: {
  t: Task
  w: Work
  pick: () => void
  change: Change
  addChild: () => void
  review?: () => void
  pending: Pending[]
  selected: boolean
  list?: boolean
}) {
  const { t: tr } = useI18n()
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (selected) card.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [selected, t.state])
  const Icon = statusIcon(columnOf(w.tasks.columns, t.state)),
    finished = completed(t, w.tasks.columns),
    waiting = w.tasks.blocked(t),
    active = working(w, t)
  const run =
    active.find((r) => status(resolve(w.sources, r)) === 'waiting') ||
    active.find((r) => status(resolve(w.sources, r)) === 'working') ||
    active[0] ||
    t.runs[0]
  const mood = pending.length ? 'waiting' : run && status(resolve(w.sources, run))
  const children = childTasks(w.tasks.items, t.name)
  const mark = (
    <small className="ftMark">
      {t.parent ? (
        <span className="ftParentId" data-tip={tr('tasks.parentTask') + ' #' + taskId(t.parent)}>
          #{taskId(t.parent)} <CornerDownRight />
        </span>
      ) : (
        <FileText />
      )}
      {t.name}
      {!!children.length && (
        <span className="ftChildCount" data-tip={tr('tasks.childTasks')}>
          <ListTree />
          {children.filter((child) => completed(child, w.tasks.columns)).length}/{children.length}
        </span>
      )}
    </small>
  )
  const tag = (
    <span className="ftTags" title={t.tags.join(', ')}>
      {t.tags.slice(0, list ? 1 : 3).map((x) => (
        <span key={x} className="ftTag" {...tagTint(w, x)}>
          {x}
        </span>
      ))}
      {t.tags.length > (list ? 1 : 3) && <small>+{t.tags.length - (list ? 1 : 3)}</small>}
    </span>
  )
  const meter = !!t.checks.length && (
    <small>
      <ListChecks />
      {done(t)}/{t.checks.length}
    </small>
  )
  const action = review
    ? tr('tasks.review')
    : run
      ? mood === 'waiting'
        ? tr('tasks.needsYou')
        : active.length && mood
          ? tr(`terminals.mood_${mood === 'unknown' ? 'open' : mood}`)
          : tr('tasks.viewRun')
      : waiting.length
        ? waiting.length === 1 && w.tasks.get(waiting[0])
          ? tr('tasks.blockedBy') + taskId(waiting[0])
          : tr('tasks.reviewBlockers')
        : finished
          ? tr('tasks.Done')
          : tr('tasks.run')
  const priority = <PriorityIcon value={t.priority} />
  const choose = () =>
    run
      ? w.ctx.openTasks(w.id, 'manage/' + t.name + '/' + run.id)
      : waiting.length
        ? waiting.length === 1 && w.tasks.get(waiting[0])
          ? w.ctx.openTasks(w.id, 'details/' + waiting[0])
          : dialog({ id: w.id, view: 'blockers', task: t.name })
        : dialog({ id: w.id, view: 'launch', task: t.name })
  return (
    <article
      ref={card}
      className={list ? 'ftEntry' : 'ftCard'}
      data-selected={selected}
      data-card={t.name}
    >
      <button className="ftCardBody" onClick={pick} aria-pressed={selected}>
        {list ? (
          <>
            <Icon />
            {mark}
            <strong>{t.title}</strong>
            {tag}
            {meter}
            {priority}
          </>
        ) : (
          <>
            <span className="ftBetween">
              {mark}
              {priority}
            </span>
            <strong>{t.title}</strong>
            <span className="ftBetween">
              {tag}
              {meter}
            </span>
          </>
        )}
      </button>
      {!list && !!pending.length && <TaskQuestions ctx={w.ctx} pending={pending} />}
      <div className="ftCardFoot">
        <Assignees w={w} t={t} change={change} card />
        <button
          className="ftQuickChild"
          aria-label={tr('tasks.addChildTask') + ' · ' + t.title}
          data-tip={tr('tasks.addChildTask')}
          onClick={addChild}
        >
          <ListPlus />
        </button>
        <button
          disabled={!run && !waiting.length && finished}
          onClick={pending.length ? () => reply(w.ctx, pending[0]) : (review ?? choose)}
          data-mood={review ? 'review' : mood}
          data-tip={review && tr('tasks.readyForReview')}
        >
          {review ? (
            <FileCheck />
          ) : run ? (
            <SquareTerminal />
          ) : waiting.length ? (
            <LockKeyhole />
          ) : finished ? (
            <Check />
          ) : (
            <Play />
          )}
          {action}
          {pending.length > 1 && ' · ' + pending.length}
        </button>
      </div>
    </article>
  )
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="ftEmpty">
      <ListChecks />
      {children}
    </div>
  )
}
export function Tasks({ ctx, sessions }: { ctx: Ctx; sessions?: LiveSession[] }) {
  const { t: tr } = useI18n()
  const w = useWork(ctx, ctx.a.id),
    { id, tasks, location } = w
  const [history, trail] = useState<string[]>([])
  const [mobileRun, mobile] = useState(false)
  const [view, mode] = useState('Board'),
    [selected, select] = useState(''),
    [focus, focusOn] = useState(''),
    [run, showRun] = useState(''),
    [pane, tab] = useState('Details'),
    [q, search] = useState(''),
    [filter, filterBy] = useState<string>(filters[0]),
    [newTask, create] = useState<Task>(),
    [addingChild, showChild] = useState(false),
    [problem, alert] = useState(''),
    [undo, remember] = useState<{
      edits: Edit[]
      order?: string[]
      group?: object
    }>()
  const last = useRef('Board'),
    scroll = useRef<HTMLDivElement>(null)
  const cols = tasks.columns
  const doneColumn = cols.find((c) => c.stage === 'done')
  const reopenColumn = cols.find((c) => c.id !== unplaced.id && c.stage === 'todo') ?? unplaced
  const filterNames = [
    tr('tasks.allTasks'),
    tr('tasks.readyToRun'),
    tr('tasks.readyForReview'),
    tr('tasks.blocked'),
    tr('tasks.needsYou'),
    tr('tasks.inASession'),
    tr('tasks.highPriority'),
    tr('tasks.changedFiles'),
  ]
  const all = tasks.items,
    manage = view === 'Manage',
    map = view === 'Map'
  const open = useMemo(
    () => openSessions(id, ctx.terminals.list, ctx.outside.list),
    [id, ctx.terminals.list, ctx.outside.list],
  )
  const questions = useMemo(() => questionIndex(open, sessions ?? []), [open, sessions])
  const restingRun = useMemo(
    () => reviewIndex([...open, ...w.sources.filter((s) => s.stored?.runs)]),
    [open, w.sources],
  )
  const review = (task: Task) =>
    !completed(task, cols) && !tasks.blocked(task).length && !questions(task).length
      ? restingRun(task)
      : undefined
  const current = tasks.get(selected) ?? (manage ? all[0] : undefined)
  // On the map without one, all tasks are in view.
  const focused = current ?? (map ? tasks.get(focus) : undefined)
  const page = useRef<HTMLDivElement>(null)
  const live = current && working(w, current)
  const pending = current ? questions(current) : []
  const isDone = current && completed(current, cols)
  const doneCount = all.filter((t) => completed(t, cols)).length
  const r =
    current?.runs.find((x) => x.id === run) ||
    live?.find((x) => status(resolve(w.sources, x)) === 'waiting') ||
    live?.find((x) => status(resolve(w.sources, x)) === 'working') ||
    live?.[0] ||
    current?.runs[0]
  const source = r && resolve(w.sources, r)
  const reviewing = pane === 'Results' && r
  function leaveResults(next = 'Details') {
    if (reviewing) showRun('')
    tab(next)
  }
  const pick = (name: string) => {
    trail([])
    showChild(false)
    select(name)
    if (name) focusOn(name)
    tab('Details')
    alert('')
    remember(undefined)
    showRun('')
  }
  function changeView(next: string) {
    mobile(false)
    if (next !== 'Manage') last.current = next
    mode(next)
    if (next === 'Manage' || next === 'Map') {
      if (next === 'Manage') select((focused ?? all[0])?.name || '')
      else {
        focusOn(current?.name ?? '')
        // Keep the canvas accessible when Details would cover it.
        if (page.current && page.current.clientWidth <= 890) pick('')
      }
      search('')
      filterBy(filters[0])
    }
  }
  const actions: Actions = {
    pick(name) {
      if (manage) mode(last.current)
      pick(name)
      if (name && current && current.name !== name) trail([...history, current.name])
    },
    manage(t, r) {
      changeView('Manage')
      mobile(true)
      pick(t.name)
      showRun(r?.id || '')
      if (r && ctx.terminals.find(r.id)) ctx.terminals.choose(r.id)
    },
    map(t) {
      changeView('Map')
      focusOn(t.name)
    },
    unlink(edits) {
      if (!edits.length) return
      alert('')
      remember({ edits })
      tasks.putMany(edits.map(({ before, after }) => ({ ...before, ...after })))
    },
  }
  useEffect(() => {
    const [to, name, target] = ctx.tab.split('/')
    if (to === 'new' && tasks.loaded) {
      add()
      ctx.go('tasks')
    } else if (name) {
      mobile(to === 'manage')
      mode(to === 'manage' ? 'Manage' : 'Board')
      pick(name)
      showRun(target || '')
      // Consume the deep link so choosing the same run again can reopen Manage.
      ctx.go('tasks')
    }
  }, [ctx.tab, tasks.loaded])
  useEffect(() => {
    if (scroll.current && !addingChild) scroll.current.scrollTop = 0
  }, [selected, pane])
  useEffect(() => {
    if (!undo && !problem) return
    const timer = setTimeout(() => {
      remember(undefined)
      alert('')
    }, 5000)
    return () => clearTimeout(timer)
  }, [undo, problem])
  // Escape goes back one step at a time. Only when nothing is open any more it leaves the page.
  const inside = manage || !!selected || (map && !!focused)
  useEffect(() => {
    if (!inside) return
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        document.querySelector('dialog[open], .popAt, .ftStyles, [data-dragging]') ||
        (e.target as HTMLElement)?.closest?.(
          'input,textarea,select,[contenteditable],.tmMain,.pvBeside',
        )
      )
        return
      e.stopPropagation()
      if (manage) mode(last.current)
      else if (selected) pick('')
      else focusOn('')
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [inside, manage, selected])
  const update = (t: Task, patch: Partial<Task>, group?: object, order?: string[]) => {
    const before = tasks.get(t.name)
    if (!before) return
    if (patch.state !== undefined && patch.state !== before.state) {
      void changeStatus(
        tasks,
        before,
        patch.state,
        tr,
        alert,
        (latest) => save(latest, patch, group, order),
        w.sources,
      )
    } else save(before, patch, group, order)
  }
  function save(before: Task, patch: Partial<Task>, group?: object, order?: string[]) {
    const changedTask = Object.entries(patch).some(([k, v]) => before[k as keyof Task] !== v)
    if (!changedTask && !order) return
    const oldOrder = order && tasks.order
    alert('')
    remember((old) => {
      const original = group && old?.group === group ? old.edits[0].before : before
      return !order &&
        Object.entries(patch).every(
          ([k, v]) => JSON.stringify(original[k as keyof Task]) === JSON.stringify(v),
        )
        ? undefined
        : { edits: [{ before: original, after: patch }], group, order: oldOrder }
    })
    if (changedTask) tasks.put({ ...before, ...patch })
    if (order) tasks.setOrder(order)
  }
  const drag = useBoardDrag((from, to, name, before) => {
    if (tasks.invalid.includes(boardFile)) return
    if (name) {
      const task = tasks.get(name)
      if (!task || task.state !== from || !cols.some((c) => c.id === to)) return
      const order = cardOrder(all, name, to, before)
      if (order) update(task, { state: to }, undefined, order)
    } else {
      const next = moveColumn(cols, from, to)
      if (next !== cols) tasks.setColumns(next)
    }
  })
  const change: Change = (patch, g) => {
    if (current) update(current, patch, g)
  }
  function add(state = unplaced.id) {
    create(blank(nextTaskName(tasks), state))
  }
  const changed = (t: Task) => tasks.pending.has(t.name) || tasks.original.get(t.name) !== t.raw
  const rows = all.filter((t) => {
    if (
      q &&
      ![
        t.title,
        t.name,
        '#' + taskId(t.name),
        ...t.tags,
        ...t.owners.map((x) => owner(x, tr)),
        statusName(columnOf(cols, t.state), tr),
        t.description,
        ...t.runs.map((r) => r.title),
        ...t.checks.map((c) => c.text),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase())
    )
      return false
    switch (filter) {
      case 'ready':
        return (
          columnOf(cols, t.state).stage === 'todo' && !tasks.blocked(t).length && !working(w, t).length
        )
      case 'review':
        return !!review(t)
      case 'blocked':
        return !!tasks.blocked(t).length
      case 'waiting':
        return !!questions(t).length
      case 'session':
        return !!t.runs.length
      case 'high':
        return t.priority === 'High' || t.priority === 'Urgent'
      case 'modified':
        return changed(t)
      default:
        return true
    }
  })
  const feedback = (
    <span className="ftFeedback" role="status">
      {!!tasks.pending.size && !tasks.error
        ? tr('tasks.saving')
        : undo && (
            <>
              <Check />
              {tr('tasks.updated')}
            </>
          )}
      {undo && (
        <button
          className="iconBtn small"
          aria-label={tr('tasks.undoLastEdit')}
          data-tip={tr('tasks.undoLastEdit')}
          onClick={() => {
            for (const { before, after } of undo.edits) {
              const latest = tasks.get(before.name)
              if (
                !latest ||
                Object.entries(after).some(
                  ([k, v]) => JSON.stringify(latest[k as keyof Task]) !== JSON.stringify(v),
                )
              )
                continue
              const restore = Object.fromEntries(
                Object.keys(after).map((k) => [k, before[k as keyof Task]]),
              )
              if (Object.keys(restore).some((k) => restore[k] !== latest[k as keyof Task]))
                tasks.put({ ...latest, ...restore })
              if (undo.order) tasks.setOrder(undo.order)
            }
            remember(undefined)
          }}
        >
          <RotateCcw />
        </button>
      )}
    </span>
  )
  const chooseTask = (
    <select
      className="ftSelect"
      aria-label={tr('tasks.chooseTask')}
      value={focused?.name}
      onChange={(e) => (map && !current ? focusOn(e.target.value) : pick(e.target.value))}
    >
      {all.map((t) => (
        <option key={t.name} value={t.name}>
          #{taskId(t.name)} · {t.title}
        </option>
      ))}
    </select>
  )
  if (location?.mode === 'off')
    return (
      <Empty>
        <h2>{tr('tasks.tasksIsOff')}</h2>
        <button className="btn" onClick={() => ctx.go('settings')}>
          {tr('app.agentSettings')}
        </button>
      </Empty>
    )
  const fields = current && (
    <>
      <TaskQuestions ctx={ctx} pending={pending} />
      <ParentTask w={w} task={current} pick={pick} change={change} />
      <TextFields w={w} t={current} change={change} pick={actions.pick} />
      <Properties w={w} t={current} change={change} />
      <ChildTasks
        w={w}
        task={current}
        pick={pick}
        adding={addingChild}
        show={showChild}
        unlink={actions.unlink}
      />
    </>
  )
  const launch = () => current && dialog({ id, view: 'launch', task: current.name })
  return (
    <div ref={page} className="ftPage" data-manage={manage} data-panel={!!current}>
      <div className="ftWork">
        <div className="ftToolbar">
          <div className="ftTabs">
            {views.map(([label, Icon]) => (
              <button key={label} aria-pressed={view === label} onClick={() => changeView(label)}>
                <Icon />
                {tr(`tasks.${label}`)}
              </button>
            ))}
          </div>
          <button
            className="btn ghost ftLocation"
            data-tip={tr('app.agentSettings')}
            onClick={() => ctx.go('settings')}
          >
            <FolderOpen />
            <span className="cut">
              {inProject(location) ? '.tasks/' : location?.folder || 'Fledgent'}
            </span>
          </button>
          {!manage && (
            <>
              <div className="ftSpacer" />
              {map && focused ? (
                <>
                  <button
                    className="btn ftWholeButton"
                    aria-label={tr('tasks.allTasks')}
                    data-tip={tr('tasks.allTasks')}
                    onClick={() => {
                      pick('')
                      focusOn('')
                    }}
                  >
                    <Network /> <span>{tr('tasks.allTasks')}</span>
                  </button>
                  {chooseTask}
                </>
              ) : (
                <>
                  <label className="ftSearch">
                    <Search />
                    <input
                      type="search"
                      value={q}
                      placeholder={tr('tasks.searchTasks')}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <label
                    className="ftFilter"
                    title={filterNames[filters.indexOf(filter as (typeof filters)[number])]}
                    data-on={filter !== filters[0]}
                  >
                    <ListFilter />
                    <span>{tr('tasks.filter')}</span>
                    <select
                      value={filter}
                      aria-label={tr('tasks.filterTasks')}
                      onChange={(e) => filterBy(e.target.value)}
                    >
                      {filters.map((f, i) => (
                        <option key={f} value={f}>
                          {filterNames[i]}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {!map && tasks.loaded && (
                <ColumnButton
                  w={w}
                  changed={() => {
                    remember(undefined)
                    if (!rows.length) {
                      search('')
                      filterBy(filters[0])
                    }
                  }}
                />
              )}
              <button className="btn primary" disabled={!tasks.loaded} onClick={() => add()}>
                <Plus /> {tr('tasks.newTask')}
              </button>
            </>
          )}
        </div>
        <FileProblem files={tasks} />
        {problem && (
          <div className="ftProblem" role="alert">
            {problem}
          </div>
        )}
        {!tasks.loaded ? (
          <Empty>{tr('tasks.readingTasks')}</Empty>
        ) : !all.length && view !== 'Board' ? (
          <Empty>
            <h2>{tr('tasks.createYourFirstTask')}</h2>
            <p>
              {tr('tasks.eachTaskLivesInA')} <code>{tasks.path}</code>.
            </p>
            <button className="btn primary" onClick={() => add()}>
              <Plus />
              {tr('tasks.newTask')}
            </button>
          </Empty>
        ) : manage && current ? (
          <div className="ftManager" key={current.name}>
            <div className="ftBetween">
              {chooseTask}
              <button className="btn small" onClick={() => actions.pick(current.name)}>
                <ListChecks />
                {tr('tasks.details')}
              </button>
            </div>
            <div className="ftBetween">
              <code>
                {current.name} · {statusName(columnOf(cols, current.state), tr)}
              </code>
              {feedback}
            </div>
            {fields}
            <Connections w={w} selected={r?.id} t={current} actions={actions} manage />
            <Checklist w={w} t={current} change={change} actions={actions} selected={r} />
          </div>
        ) : map && focused ? (
          <TaskMap
            key={focused.name}
            w={w}
            task={focused}
            actions={actions}
            details={!!current}
            focus={current ? actions.pick : focusOn}
          />
        ) : !rows.length && all.length ? (
          <Empty>
            {tr('tasks.noMatchingTasks')}
            <button
              className="btn"
              onClick={() => {
                search('')
                filterBy(filters[0])
              }}
            >
              {tr('tasks.clearFilters')}
            </button>
          </Empty>
        ) : map ? (
          <WholeMap w={w} tasks={rows} asked={filter + ' ' + q} focus={focusOn} />
        ) : (
          <div className="ftCanvas">
            <div className={view === 'List' ? 'ftList' : 'ftBoard'} onPointerDown={drag}>
              {cols.map((col) => {
                const i = col.id,
                  name = statusName(col, tr)
                const group = rows.filter((t) => t.state === i),
                  Icon = statusIcon(col)
                return (
                  <section className="ftLane" key={i} data-stage={col.stage} data-column={i}>
                    <header>
                      <Icon />
                      <span className="cut" title={name}>
                        {name}
                      </span>
                      <small>{group.length}</small>
                      <span className="ftSpacer" />
                      <ColumnButton w={w} column={col} changed={() => remember(undefined)} />
                      <button
                        className="iconBtn small"
                        aria-label={tr('tasks.addTaskIn') + ' ' + name}
                        data-tip={tr('tasks.addTaskIn') + ' ' + name}
                        onClick={() => add(i)}
                      >
                        <Plus />
                      </button>
                    </header>
                    {group.map((t) => {
                      const ready = review(t)
                      return (
                        <TaskCard
                          pending={questions(t)}
                          review={
                            ready &&
                            (() => {
                              pick(t.name)
                              showRun(ready.id)
                              tab('Results')
                            })
                          }
                          key={t.name}
                          w={w}
                          t={t}
                          selected={t === current}
                          list={view === 'List'}
                          pick={() => pick(t.name)}
                          change={(patch) => update(t, patch)}
                          addChild={() => {
                            pick(t.name)
                            showChild(true)
                          }}
                        />
                      )
                    })}
                    {view === 'Board' && !group.length && (
                      <button className="ftText ftHere" onClick={() => add(i)}>
                        <Plus />
                        {tr('tasks.addTask')}
                      </button>
                    )}
                  </section>
                )
              })}
            </div>
          </div>
        )}
        {!manage && (
          <div className="ftShelf">
            <progress value={doneCount} max={all.length || 1} />
            {doneCount} {tr('tasks.of')} {all.length} {tr('tasks.done')}
            <div className="ftSpacer" />
            {!current && undo && feedback}
            <button onClick={() => filterBy('modified')}>
              {all.filter(changed).length} {tr('tasks.changed')}
            </button>
            <button
              className="iconBtn small"
              aria-label={tr('tasks.refreshFiles')}
              data-tip={tr('tasks.refreshFiles')}
              onClick={() => void tasks.load(true)}
            >
              <RotateCcw />
            </button>
          </div>
        )}
      </div>
      {current &&
        (manage ? (
          <div className="ftViewer" data-show={mobileRun}>
            <button className="ftBack btn" onClick={() => mobile(false)}>
              {tr('tasks.backToTask')}
            </button>
            {source ? (
              <Viewer ctx={ctx} source={source} />
            ) : (
              <Empty>
                <h3>{r ? tr('tasks.thisRunIsUnavailable') : tr('tasks.noLinkedRuns')}</h3>
                <button className="btn primary" onClick={launch}>
                  <Plus /> {tr('tasks.newRun')}
                </button>
              </Empty>
            )}
          </div>
        ) : (
          <aside className="ftPanel" aria-label={tr('tasks.taskDetails')}>
            <header>
              <div className="ftTabs" data-results={!!r}>
                {['Details', 'Markdown'].map((key, i) => (
                  <button key={key} aria-pressed={pane === key} onClick={() => leaveResults(key)}>
                    {i ? <FileCode /> : <ListChecks />}
                    {key === 'Details' ? tr('tasks.details') : key}
                  </button>
                ))}
                {r && (
                  <button
                    aria-pressed={!!reviewing}
                    aria-label={tr('app.page_results')}
                    data-tip={tr('app.page_results')}
                    onClick={() => {
                      showRun(r.id)
                      tab('Results')
                    }}
                  >
                    <FileCheck />
                    <span>{tr('app.page_results')}</span>
                  </button>
                )}
              </div>
              <div className="ftSpacer" />
              {feedback}
              <button
                className="iconBtn small"
                aria-label={tr('tasks.copyMarkdown')}
                data-tip={tr('tasks.copyMarkdown')}
                onClick={() =>
                  ctx.copy(
                    tasks.pending.has(current.name)
                      ? taskMarkdown(current)
                      : (current.raw ?? taskMarkdown(current)),
                  )
                }
              >
                <Copy />
              </button>
              <button
                className="iconBtn small"
                aria-label={tr('tasks.closeDetails')}
                data-tip={tr('tasks.closeDetails')}
                onClick={() => pick('')}
              >
                <X />
              </button>
            </header>
            <div className={reviewing ? 'ftResults' : 'ftBody'} ref={scroll} key={current.name}>
              {reviewing ? (
                <TaskResults
                  w={w}
                  task={current}
                  run={reviewing}
                  choose={showRun}
                  close={() => leaveResults()}
                />
              ) : pane !== 'Markdown' ? (
                <>
                  {history.length > 0 && (
                    <button
                      className="ftText"
                      onClick={() => {
                        pick(history.at(-1)!)
                        trail(history.slice(0, -1))
                      }}
                    >
                      ← {tr('tasks.backToTask')} #{taskId(history.at(-1)!)}
                    </button>
                  )}
                  {fields}
                  <Connections w={w} t={current} actions={actions} onMap={map} />
                  <Checklist w={w} t={current} change={change} actions={actions} />
                  <TaskFile
                    path={inProject(location) ? '.tasks' : tasks.path}
                    t={current}
                    open={() => tab('Markdown')}
                  />
                </>
              ) : (
                <>
                  <TaskPath folder={tasks.path} name={current.name} />
                  <pre className="ftRaw">
                    {tasks.pending.has(current.name)
                      ? taskMarkdown(current)
                      : (current.raw ?? taskMarkdown(current))}
                  </pre>
                  {changed(current) && (
                    <details>
                      <summary>{tr('tasks.beforeThisEditSession')}</summary>
                      <pre className="ftRaw">
                        {tasks.original.get(current.name) || tr('tasks.newFile')}
                      </pre>
                    </details>
                  )}
                </>
              )}
            </div>
            <footer>
              {doneColumn && (
                <button
                  className="btn"
                  onClick={() => change({ state: isDone ? reopenColumn.id : doneColumn.id })}
                >
                  <Check />
                  {isDone
                    ? tr('tasks.reopen')
                    : tasks.blocked(current).length
                      ? tr('tasks.reviewBlockers')
                      : tr('tasks.markDone')}
                </button>
              )}
              <button
                className="btn primary"
                onClick={() =>
                  !reviewing && pending.length
                    ? reply(ctx, pending[0])
                    : reviewing || live?.length
                      ? actions.manage(current, r)
                      : launch()
                }
              >
                {pending.length || reviewing || live?.length ? <ArrowUpRight /> : <Play />}
                {!reviewing && pending.length
                  ? tr('tasks.reply')
                  : reviewing || live?.length
                    ? status(source) === 'waiting'
                      ? tr('tasks.reply')
                      : tr('tasks.openRun')
                    : tr('tasks.newRun')}
              </button>
            </footer>
          </aside>
        ))}
      {newTask && (
        <NewTask
          w={w}
          task={newTask}
          close={() => create(undefined)}
          save={(t, handoff) => {
            if (tasks.versions.has(t.name) || tasks.get(t.name)) t = { ...t, name: nextTaskName(tasks) }
            tasks.put(t, true)
            if (handoff) {
              const h = w.notes.get(handoff.note.name) ?? handoff.note
              const path = taskPath(tasks, t)
              if (!h.tasks.includes(path)) w.notes.put({ ...h, tasks: [...h.tasks, path] }, true)
            }
            create(undefined)
            pick(t.name)
            if (manage) mode('Board')
            search('')
            filterBy(filters[0])
          }}
        />
      )}
    </div>
  )
}
