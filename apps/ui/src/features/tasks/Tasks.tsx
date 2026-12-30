import { useI18n } from '../../i18n/I18nProvider'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  Columns3,
  Copy,
  FileCode,
  FileText,
  FolderOpen,
  List,
  ListChecks,
  ListFilter,
  LockKeyhole,
  Network,
  Play,
  Plus,
  RotateCcw,
  Search,
  SquareTerminal,
  X,
} from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Terminals } from '../terminals/Terminals'
import { useOwn } from '../terminals/own'
import { keyOf } from '../terminals/model'
import { blank, blocked, filename, states, taskId, taskMarkdown, type Source, type Task } from './model'
import { dialog, resolve, status, useWork, working, type Work } from './work'
import {
  Checklist,
  ClientIcon,
  Connections,
  icons,
  NewTask,
  owner,
  Properties,
  TaskFile,
  TextFields,
  type Actions,
  type Change,
} from './Editor'
import { FileProblem } from './Handoffs'

const views = [
  ['Board', Columns3],
  ['List', List],
  ['Map', Network],
  ['Manage', SquareTerminal],
] as const
const filters = ['all', 'ready', 'blocked', 'waiting', 'session', 'high', 'modified'] as const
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
  selected,
  list = false,
}: {
  t: Task
  w: Work
  pick: () => void
  selected: boolean
  list?: boolean
}) {
  const { t: tr } = useI18n()
  const Icon = icons[t.state],
    waiting = blocked(t, w.tasks.items),
    active = working(w, t)
  const run = active.find((r) => status(resolve(w.sources, r)) === 'waiting') || active[0] || t.runs[0]
  const mood = run && status(resolve(w.sources, run))
  const mark = (
    <small className="ftMark">
      <FileText />
      {t.name}
    </small>
  )
  const tag = t.tag ? <span className="ftTag">{t.tag}</span> : <span />
  const meter = !!t.checks.length && (
    <small>
      <ListChecks />
      {done(t)}/{t.checks.length}
    </small>
  )
  const action = run
    ? mood === 'waiting'
      ? tr('tasks.needsYou')
      : active.length && mood
        ? tr(`terminals.mood_${mood === 'unknown' ? 'open' : mood}`)
        : tr('tasks.viewRun')
    : waiting.length
      ? tr('tasks.blockedBy') + taskId(waiting[0])
      : t.state === 2
        ? tr('tasks.Done')
        : tr('tasks.run')
  const priority = (
    <span className="ftBars" data-level={t.priority} title={t.priority + ' · ' + tr('tasks.priority')}>
      <i />
      <i />
      <i />
    </span>
  )
  const choose = () =>
    run
      ? w.ctx.openTasks(w.id, 'manage/' + t.name + '/' + run.id)
      : waiting.length
        ? w.tasks.get(waiting[0])
          ? w.ctx.openTasks(w.id, 'details/' + waiting[0])
          : pick()
        : dialog({ id: w.id, view: 'launch', task: t.name })
  return (
    <article
      className={list ? 'ftEntry' : 'ftCard'}
      data-selected={selected}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('application/x-fledgent-task', t.name)}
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
      <div className="ftCardFoot">
        <span>
          <ClientIcon id={run?.client || t.owner} />
          {owner(run?.client || t.owner, tr)}
        </span>
        <button disabled={!run && !waiting.length && t.state === 2} onClick={choose} data-mood={mood}>
          {run ? (
            <SquareTerminal />
          ) : waiting.length ? (
            <LockKeyhole />
          ) : t.state === 2 ? (
            <Check />
          ) : (
            <Play />
          )}
          {action}
        </button>
      </div>
    </article>
  )
}
function Graph({ t, w, pick }: { t: Task; w: Work; pick: (name: string) => void }) {
  const { t: tr } = useI18n()
  const rows = w.tasks.items
  const stateNames = [tr('tasks.todo'), tr('tasks.progress'), tr('tasks.Done')]
  const node = (x: Task) => {
    const Icon = icons[x.state]
    return (
      <button className="ftNode" key={x.name} onClick={() => pick(x.name)}>
        <small>
          <Icon />#{taskId(x.name)} · {stateNames[x.state]}
        </small>
        <b>{x.title}</b>
      </button>
    )
  }
  const left = rows.filter((x) => t.needs.includes(x.name)),
    right = rows.filter((x) => x.needs.includes(t.name)),
    related = rows.filter((x) => x.related.includes(t.name) || t.related.includes(x.name))
  return (
    <div className="ftGraph">
      <div>
        <h3>{tr('tasks.prerequisites')}</h3>
        {left.map(node)}
        {!left.length && <small>{tr('tasks.none')}</small>}
      </div>
      <div className="ftCenter">{node(t)}</div>
      <div>
        <h3>{tr('tasks.upNext')}</h3>
        {right.map(node)}
        {!right.length && <small>{tr('tasks.none')}</small>}
      </div>
      <section>
        <h3>{tr('tasks.relatedTasksAndRuns')}</h3>
        {related.map(node)}
        {t.runs.map((r) => (
          <button
            className="ftNode"
            key={r.id}
            onClick={() => w.ctx.openTasks(w.id, 'manage/' + t.name + '/' + r.id)}
          >
            <small>
              <SquareTerminal />
              {owner(r.client, tr)}
            </small>
            {r.title}
          </button>
        ))}
        {!t.runs.length && !related.length && <small>{tr('tasks.openThisTaskToLink')}</small>}
      </section>
    </div>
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
export function Tasks({ ctx }: { ctx: Ctx }) {
  const { t: tr } = useI18n()
  const w = useWork(ctx, ctx.a.id),
    { id, tasks, location } = w
  const [history, trail] = useState<string[]>([])
  const [mobileRun, mobile] = useState(false)
  const [view, mode] = useState('Board'),
    [selected, select] = useState(''),
    [run, showRun] = useState(''),
    [pane, tab] = useState('Details'),
    [q, search] = useState(''),
    [filter, filterBy] = useState<string>(filters[0]),
    [newTask, create] = useState<Task>(),
    [problem, alert] = useState(''),
    [undo, remember] = useState<{ before: Task; after: Partial<Task>; group?: object }>()
  const last = useRef('Board'),
    scroll = useRef<HTMLDivElement>(null)
  const stateNames = [tr('tasks.todo'), tr('tasks.progress'), tr('tasks.Done')]
  const filterNames = [
    tr('tasks.allTasks'),
    tr('tasks.readyToRun'),
    tr('tasks.blocked'),
    tr('tasks.needsYou'),
    tr('tasks.inASession'),
    tr('tasks.highPriority'),
    tr('tasks.changedFiles'),
  ]
  const all = tasks.items,
    manage = view === 'Manage',
    map = view === 'Map'
  const current = tasks.get(selected) ?? (manage ? all[0] : undefined)
  const live = current && working(w, current)
  const r =
    current?.runs.find((x) => x.id === run) ||
    live?.find((x) => status(resolve(w.sources, x)) === 'waiting') ||
    live?.[0] ||
    current?.runs[0]
  const source = r && resolve(w.sources, r)
  const pick = (name: string) => {
    trail([])
    select(name)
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
      select(current?.name || all[0]?.name || '')
      search('')
      filterBy(filters[0])
    }
  }
  const actions: Actions = {
    pick(name) {
      if (manage) mode(last.current)
      pick(name)
      if (current && current.name !== name) trail([...history, current.name])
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
      pick(t.name)
    },
  }
  useEffect(() => {
    const [to, name, target] = ctx.tab.split('/')
    if (name) {
      mobile(to === 'manage')
      mode(to === 'manage' ? 'Manage' : 'Board')
      pick(name)
      showRun(target || '')
      // Consume the deep link so choosing the same run again can reopen Manage.
      ctx.go('tasks')
    }
  }, [ctx.tab])
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [selected, pane])
  useEffect(() => {
    if (!undo && !problem) return
    const timer = setTimeout(() => {
      remember(undefined)
      alert('')
    }, 5000)
    return () => clearTimeout(timer)
  }, [undo, problem])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable],.tmMain')
      )
        return
      if (e.key === 'Escape') {
        if (manage) mode(last.current)
        else pick('')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [manage])
  const update = (t: Task, patch: Partial<Task>, group?: object) => {
    const before = tasks.get(t.name)
    if (!before) return
    if (patch.state !== undefined && patch.state !== before.state) {
      const lock = blocked(before, all)[0]
      if (patch.state && lock) return alert(tr('tasks.finish') + taskId(lock) + ' ' + tr('tasks.first'))
      if (patch.state === 2 && working(w, before).length) return alert(tr('tasks.finishOrStopTheActive'))
    }
    if (Object.entries(patch).every(([k, v]) => before[k as keyof Task] === v)) return
    alert('')
    remember((old) => {
      const original = group && old?.group === group ? old.before : before
      return Object.entries(patch).every(
        ([k, v]) => JSON.stringify(original[k as keyof Task]) === JSON.stringify(v),
      )
        ? undefined
        : { before: original, after: patch, group }
    })
    tasks.put({ ...before, ...patch })
  }
  const change: Change = (patch, g) => {
    if (current) update(current, patch, g)
  }
  function nextName() {
    const names = [...tasks.versions.keys(), ...all.map((t) => t.name)]
    return filename(names.reduce((max, x) => Math.max(max, taskId(x)), 0) + 1)
  }
  function add(state = 0) {
    create(blank(nextName(), state))
  }
  const changed = (t: Task) => tasks.pending.has(t.name) || tasks.original.get(t.name) !== t.raw
  const rows = all.filter((t) => {
    if (
      q &&
      ![
        t.title,
        t.name,
        '#' + taskId(t.name),
        t.tag,
        t.owner,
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
        return !t.state && !blocked(t, all).length && !working(w, t).length
      case 'blocked':
        return !!blocked(t, all).length
      case 'waiting':
        return working(w, t).some((r) => status(resolve(w.sources, r)) === 'waiting')
      case 'session':
        return !!t.runs.length
      case 'high':
        return t.priority === 'High'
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
            const latest = tasks.get(undo.before.name)
            if (
              latest &&
              Object.entries(undo.after).every(
                ([k, v]) => JSON.stringify(latest[k as keyof Task]) === JSON.stringify(v),
              )
            ) {
              const restore = Object.fromEntries(
                Object.keys(undo.after).map((k) => [k, undo.before[k as keyof Task]]),
              )
              tasks.put({ ...latest, ...restore })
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
      value={current?.name || all[0]?.name}
      onChange={(e) => pick(e.target.value)}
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
  const launch = () => current && dialog({ id, view: 'launch', task: current.name })
  return (
    <div className="ftPage" data-manage={manage} data-panel={!!current}>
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
              {location?.mode === 'project' ? '.tasks/' : location?.folder || 'Fledgent'}
            </span>
          </button>
          {!manage && (
            <>
              <div className="ftSpacer" />
              {!map && (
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
        ) : !all.length ? (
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
                {current.name} · {stateNames[current.state]}
              </code>
              {feedback}
            </div>
            <TextFields w={w} t={current} change={change} pick={actions.pick} />
            <Properties t={current} change={change} />
            <Connections w={w} selected={r?.id} t={current} actions={actions} manage />
            <Checklist t={current} change={change} />
          </div>
        ) : !rows.length ? (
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
        ) : (
          <div className="ftCanvas">
            {map ? (
              <>
                {chooseTask}
                <Graph w={w} t={current || rows[0]} pick={pick} />
              </>
            ) : (
              <div className={view === 'List' ? 'ftList' : 'ftBoard'}>
                {states.map((_, i) => {
                  const group = rows.filter((t) => t.state === i),
                    Icon = icons[i]
                  return (
                    <section
                      className="ftLane"
                      key={i}
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes('application/x-fledgent-task'))
                          e.preventDefault()
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        const t = tasks.get(e.dataTransfer.getData('application/x-fledgent-task'))
                        if (t) update(t, { state: i })
                      }}
                    >
                      <header>
                        <Icon />
                        {stateNames[i]}
                        <small>{group.length}</small>
                        <button
                          className="iconBtn small"
                          aria-label={tr('tasks.addTaskIn') + ' ' + stateNames[i]}
                          data-tip={tr('tasks.addTaskIn') + ' ' + stateNames[i]}
                          onClick={() => add(i)}
                        >
                          <Plus />
                        </button>
                      </header>
                      {group.map((t) => (
                        <TaskCard
                          key={t.name}
                          w={w}
                          t={t}
                          selected={t === current}
                          list={view === 'List'}
                          pick={() => pick(t.name)}
                        />
                      ))}
                      {view === 'Board' && i === 0 && (
                        <button className="ftText ftHere" onClick={() => add(i)}>
                          <Plus />
                          {tr('tasks.addTask')}
                        </button>
                      )}
                    </section>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {!manage && (
          <div className="ftShelf">
            <progress value={all.filter((t) => t.state === 2).length} max={all.length || 1} />
            {all.filter((t) => t.state === 2).length} {tr('tasks.of')} {all.length} {tr('tasks.done')}
            <div className="ftSpacer" />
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
              <div className="ftTabs">
                {['Details', 'Markdown'].map((key, i) => (
                  <button key={key} aria-pressed={pane === key} onClick={() => tab(key)}>
                    {i ? <FileCode /> : <ListChecks />}
                    {key === 'Details' ? tr('tasks.details') : key}
                  </button>
                ))}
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
            <div className="ftBody" ref={scroll} key={current.name}>
              {pane === 'Details' ? (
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
                  <TextFields w={w} t={current} change={change} pick={actions.pick} />
                  <Properties t={current} change={change} />
                  <Connections w={w} t={current} actions={actions} />
                  <Checklist t={current} change={change} />
                  <TaskFile
                    path={location?.mode === 'project' ? '.tasks' : tasks.path}
                    t={current}
                    open={() => tab('Markdown')}
                  />
                </>
              ) : (
                <>
                  <code>
                    {tasks.path}/{current.name}
                  </code>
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
              <button
                className="btn"
                disabled={!!live?.length || (!!blocked(current, all).length && current.state !== 2)}
                onClick={() => change({ state: current.state === 2 ? 0 : 2 })}
              >
                <Check />
                {current.state === 2 ? tr('tasks.reopen') : tr('tasks.markDone')}
              </button>
              <button
                className="btn primary"
                onClick={() => (live?.length ? actions.manage(current, r) : launch())}
              >
                {live?.length ? <ArrowUpRight /> : <Play />}
                {live?.length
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
          save={(t) => {
            if (tasks.versions.has(t.name) || tasks.get(t.name)) t = { ...t, name: nextName() }
            tasks.put(t, true)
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
