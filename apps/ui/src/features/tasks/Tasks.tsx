import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Columns3,
  FileCheck,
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
  Trash2,
} from 'lucide-react'
import type { LiveSession } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Terminals } from '../terminals/Terminals'
import { useOwn } from '../terminals/own'
import { keyOf } from '../terminals/model'
import { reply, TaskQuestions } from './TaskQuestions'
import { reviewIndex, type Pending } from './taskSessions'
import { useTaskEditor } from './TaskPanel'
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
  type Source,
  type Task,
} from './model'
import { dialog, resolve, status, useWork, working, type Work } from './work'
import { Assignees, NewTask, owner, type Change } from './Editor'
import { FileProblem } from './FileProblem'
import { TaskMap } from './TaskMap'
import { WholeMap } from './WholeMap'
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
  remove,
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
  /** Asks first. */
  remove: () => void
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
      <button
        className="ftQuickDelete"
        aria-label={tr('tasks.deleteTask') + ' · ' + t.title}
        data-tip={tr('tasks.deleteTask')}
        onClick={remove}
      >
        <Trash2 />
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
    { tasks, location } = w
  const [mobileRun, mobile] = useState(false)
  const [view, mode] = useState('Board'),
    [focus, focusOn] = useState(''),
    [q, search] = useState(''),
    [filter, filterBy] = useState<string>(filters[0]),
    [newTask, create] = useState<Task>()
  const last = useRef('Board')
  const cols = tasks.columns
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
  const editor = useTaskEditor(w, {
    sessions,
    view,
    focus: focusOn,
    leaveManage: () => mode(last.current),
    manage(t, r) {
      changeView('Manage')
      mobile(true)
      pick(t.name, { run: r?.id })
      if (r && ctx.terminals.find(r.id)) ctx.terminals.choose(r.id)
    },
    map(t) {
      changeView('Map')
      focusOn(t.name)
    },
  })
  const { current, selected, pick, actions, r, source, open, questions, update, changed, feedback } =
    editor
  const restingRun = useMemo(
    () => reviewIndex([...open, ...w.sources.filter((s) => s.stored?.runs)]),
    [open, w.sources],
  )
  const review = (task: Task) =>
    !completed(task, cols) && !tasks.blocked(task).length && !questions(task).length
      ? restingRun(task)
      : undefined
  // On the map without one, all tasks are in view.
  const focused = current ?? (map ? tasks.get(focus) : undefined)
  const page = useRef<HTMLDivElement>(null)
  const doneCount = all.filter((t) => completed(t, cols)).length
  function changeView(next: string) {
    mobile(false)
    if (next !== 'Manage') last.current = next
    mode(next)
    if (next === 'Manage' || next === 'Map') {
      if (next === 'Manage') editor.select((focused ?? all[0])?.name || '')
      else {
        focusOn(current?.name ?? '')
        // Keep the canvas accessible when Details would cover it.
        if (page.current && page.current.clientWidth <= 890) pick('')
      }
      search('')
      filterBy(filters[0])
    }
  }
  useEffect(() => {
    const [to, name, target] = ctx.tab.split('/')
    if (to === 'new' && tasks.loaded) {
      add()
      ctx.go('tasks')
    } else if (name) {
      mobile(to === 'manage')
      mode(to === 'manage' ? 'Manage' : to === 'map' ? 'Map' : 'Board')
      pick(name, { run: target })
      // Consume the deep link so choosing the same run again can reopen Manage.
      ctx.go('tasks')
    }
  }, [ctx.tab, tasks.loaded])
  // Escape goes back one step at a time. Only when nothing is open any more it leaves the page.
  const inside = manage || !!selected || (map && !!focused)
  useEffect(() => {
    if (!inside) return
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        document.querySelector('dialog[open], .popAt, .ftStyles, [data-dragging]') ||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable],.tmMain,.pvBeside')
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
  function add(state = unplaced.id) {
    create(blank(nextTaskName(tasks), state))
  }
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
                    editor.clearUndo()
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
        {editor.problem && (
          <div className="ftProblem" role="alert">
            {editor.problem}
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
            {editor.manager}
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
                      <ColumnButton w={w} column={col} changed={editor.clearUndo} />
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
                          review={ready && (() => pick(t.name, { run: ready.id, review: true }))}
                          key={t.name}
                          w={w}
                          t={t}
                          selected={t === current}
                          list={view === 'List'}
                          pick={() => pick(t.name)}
                          change={(patch) => update(t, patch)}
                          addChild={() => pick(t.name, { addChild: true })}
                          remove={() => editor.askDelete(t.name)}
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
            {!current && feedback}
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
                <button className="btn primary" onClick={editor.launch}>
                  <Plus /> {tr('tasks.newRun')}
                </button>
              </Empty>
            )}
          </div>
        ) : (
          editor.panel
        ))}
      {editor.confirm}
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
