import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Copy,
  FileCheck,
  FileCode,
  ListChecks,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import type { LiveSession } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { changeStatus } from './changeStatus'
import { DeleteTask } from './DeleteTask'
import {
  Checklist,
  Connections,
  Properties,
  TaskFile,
  TaskPath,
  TextFields,
  type Actions,
  type Change,
} from './Editor'
import { FileProblem } from './FileProblem'
import { inProject } from './location'
import {
  completed,
  sameSession,
  taskId,
  taskMarkdown,
  unplaced,
  type Edit,
  type Run,
  type Task,
} from './model'
import { ChildTasks, ParentTask } from './TaskFamily'
import { reply, TaskQuestions } from './TaskQuestions'
import { TaskResults } from './TaskResults'
import { openSessions, questionIndex } from './taskSessions'
import { dialog, resolve, status, useWork, working, type Work } from './work'

type Options = Pick<Actions, 'manage' | 'map'> & {
  sessions?: LiveSession[]
  view?: string
  focus?: (name: string) => void
  leaveManage?: () => void
  beside?: { name: string; run: Run; close: () => void }
}

/** One editor for the Tasks page and the panel beside a conversation. */
export function useTaskEditor(w: Work, options: Options) {
  const { ctx, id, tasks, location } = w
  const { sessions, beside } = options
  const { t: tr } = useI18n()
  const [selected, select] = useState(beside?.name ?? '')
  const [history, trail] = useState<string[]>([])
  const [run, showRun] = useState(''),
    [pane, tab] = useState('Details'),
    [addingChild, showChild] = useState(false),
    [deleting, askDelete] = useState(''),
    [problem, alert] = useState(''),
    [undo, remember] = useState<{
      edits: Edit[]
      order?: string[]
      group?: object
    }>()
  const scroll = useRef<HTMLDivElement>(null)
  const cols = tasks.columns
  const doneColumn = cols.find((c) => c.stage === 'done')
  const reopenColumn = cols.find((c) => c.id !== unplaced.id && c.stage === 'todo') ?? unplaced
  const open = useMemo(
    () => openSessions(id, ctx.terminals.list, ctx.outside.list),
    [id, ctx.terminals.list, ctx.outside.list],
  )
  const questions = useMemo(() => questionIndex(open, sessions ?? []), [open, sessions])

  const current = tasks.get(selected) ?? (options.view === 'Manage' ? tasks.items[0] : undefined)
  const live = current && working(w, current)
  const pending = current ? questions(current) : []
  const isDone = current && completed(current, cols)
  const r =
    current?.runs.find((x) => x.id === run) ||
    (beside && current?.runs.find((x) => sameSession(x, beside.run))) ||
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
  const pick = (name: string, start?: { run?: string; review?: boolean; addChild?: boolean }) => {
    trail([])
    showChild(!!start?.addChild)
    select(name)
    if (name) options.focus?.(name)
    tab(start?.review ? 'Results' : 'Details')
    alert('')
    remember(undefined)
    showRun(start?.run ?? '')
  }
  const actions: Actions = {
    pick(name) {
      if (options.view === 'Manage') options.leaveManage?.()
      pick(name)
      if (name && current && current.name !== name) trail([...history, current.name])
    },
    manage: options.manage,
    map: options.map,
    unlink(edits) {
      if (!edits.length) return
      alert('')
      remember({ edits })
      tasks.putMany(edits.map(({ before, after }) => ({ ...before, ...after })))
    },
  }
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
  const change: Change = (patch, g) => {
    if (current) update(current, patch, g)
  }
  const changed = (t: Task) => tasks.pending.has(t.name) || tasks.original.get(t.name) !== t.raw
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

  const manager = current && options.view === 'Manage' && (
    <>
      {fields}
      <Connections w={w} selected={r?.id} t={current} actions={actions} manage />
      <Checklist w={w} t={current} change={change} actions={actions} selected={r} />
    </>
  )
  const panel = current && !manager && (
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
          className="iconBtn small danger"
          aria-label={tr('tasks.deleteTask')}
          data-tip={tr('tasks.deleteTask')}
          onClick={() => askDelete(current.name)}
        >
          <Trash2 />
        </button>
        <button
          className="iconBtn small"
          aria-label={tr('tasks.closeDetails')}
          data-tip={tr('tasks.closeDetails')}
          onClick={beside?.close ?? (() => pick(''))}
        >
          <X />
        </button>
      </header>
      {beside && <FileProblem files={tasks} />}
      {beside && problem && (
        <div className="ftProblem" role="alert">
          {problem}
        </div>
      )}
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
            <Connections w={w} t={current} actions={actions} onMap={options.view === 'Map'} />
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
                <pre className="ftRaw">{tasks.original.get(current.name) || tr('tasks.newFile')}</pre>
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
  )
  const leaving = tasks.get(deleting)
  const confirm = leaving && (
    <DeleteTask
      w={w}
      task={leaving}
      done={() => {
        const left = history.filter((name) => tasks.get(name))
        // From a card, another task can be open beside the board. That one stays.
        if (selected !== leaving.name) return trail(left)
        // Back to the task that led here, as the link above would do.
        pick(left.at(-1) ?? '')
        trail(left.slice(0, -1))
      }}
      close={() => askDelete('')}
    />
  )
  return {
    current,
    selected,
    select,
    pick,
    actions,
    r,
    source,
    open,
    questions,
    update,
    changed,
    problem,
    clearUndo: () => remember(undefined),
    feedback: current || undo ? feedback : null,
    manager,
    launch,
    panel,
    askDelete,
    confirm,
  }
}

type SessionPanel = { ctx: Ctx; name: string; run: Run; close: () => void }

/** Follow links between tasks without leaving the session. */
export function SessionTaskPanel({ ctx, name, run, close }: SessionPanel) {
  const w = useWork(ctx, ctx.a.id)
  const { panel, confirm, current } = useTaskEditor(w, {
    beside: { name, run, close },
    manage: (task, session) => ctx.openTasks(w.id, 'manage/' + task.name + '/' + (session?.id ?? '')),
    map: (task) => ctx.openTasks(w.id, 'map/' + task.name),
  })
  useEffect(() => {
    if ((!current && w.tasks.loaded) || w.location?.mode === 'off') close()
  }, [current, w.tasks.loaded, w.location, close])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        document.querySelector('dialog[open], .popAt, .ftStyles') ||
        (e.target as Element)?.closest?.('input,textarea,select,[contenteditable],.xterm,.pvBeside')
      )
        return
      e.stopImmediatePropagation()
      close()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [close])
  return (
    <>
      {panel}
      {confirm}
    </>
  )
}
