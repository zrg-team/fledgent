import { useEffect, useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { useLocal } from '../../lib/useLocal'
import { useWanted } from '../../lib/wanted'
import { currentSessions, finishSessions, statusProblem } from './changeStatus'
import { StatusSelect, statusName } from './Columns'
import { close, type Finish } from './dialog'
import { FileProblem } from './FileProblem'
import { useTaskLocation } from './location'
import { columnOf, completed, unplaced, taskId, type Task } from './model'
import { useFiles } from './store'
import {
  lastTasks,
  linkedSessions,
  transitions,
  resumedRuns,
  reopenTask,
  type SessionEvent,
} from './taskSessions'

const title = (task: Task) => '#' + taskId(task.name) + ' · ' + task.title

/** Keep the confirmation alive even when ending a session takes its pane off the page. */
export function FinishSessions({ ctx, choice }: { ctx: Ctx; choice: Finish }) {
  const { t } = useI18n()
  const { task, state, apply } = choice
  const sessions = useLocal(choice.sessions)
  const tasks = useFiles(choice.tasks.id, 'tasks')
  const column = columnOf(tasks.columns, state)
  const [busy, wait] = useState(false)
  const [problem, report] = useState('')
  const shared = tasks.items.filter(
    (other) =>
      other.name !== task.name &&
      !completed(other, tasks.columns) &&
      linkedSessions(other, sessions).length,
  )
  async function finish() {
    wait(true)
    report('')
    try {
      await tasks.flush()
      await tasks.load()
      const current = tasks.get(task.name)
      if (!current || current.state !== task.state || columnOf(tasks.columns, state).stage !== 'done')
        return report(t('tasks.statusChanged'))
      const problem = statusProblem(tasks, current, state, t)
      if (problem) return report(problem)
      if (!(await finishSessions(tasks.id, current, sessions)))
        return report(t('tasks.sessionsChanged'))
      const latest = tasks.get(task.name)
      if (
        !latest ||
        latest.state !== current.state ||
        latest.runs !== current.runs ||
        columnOf(tasks.columns, state).stage !== 'done' ||
        statusProblem(tasks, latest, state, t)
      )
        return report(t('tasks.statusChanged'))
      apply(latest)
      await tasks.flush()
      if (!tasks.error) close()
    } catch {
      report(t('tasks.sessionsChanged'))
    } finally {
      wait(false)
      void ctx.terminals.refresh()
    }
  }
  return (
    <Modal
      name="ftModal ftFinish"
      title={t('tasks.endResting', { count: sessions.length })}
      close={close}
      busy={busy}
      instead
    >
      <strong>{title(task)}</strong>
      <p>{t('tasks.endBeforeDone', { status: statusName(column, t) })}</p>
      <ul>
        {sessions.map((s) => (
          <li key={s.id}>
            <small>{names[s.client]} · </small>
            {s.title}
          </li>
        ))}
      </ul>
      {!!shared.length && (
        <p className="ftProblem">
          {t('tasks.sharedSessions', { tasks: shared.map(title).join(', ') })}
        </p>
      )}
      <FileProblem files={tasks} />
      {problem && (
        <p className="ftProblem" role="alert">
          {problem}
        </p>
      )}
      <div className="ftActions">
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        <button
          className="btn primary"
          disabled={busy || !!tasks.error || tasks !== choice.tasks}
          onClick={finish}
        >
          {busy ? t('tidy.stopping') : t('tasks.endAndComplete')}
        </button>
      </div>
    </Modal>
  )
}

/** Open one prompt per project, after any ongoing completion has been saved. */
export function SessionEvents({ ctx, paused }: { ctx: Ctx; paused: boolean }) {
  const { list, ready } = ctx.terminals
  const { list: outside, ready: seen } = ctx.outside
  const previous = useRef({ list, ready, outside, seen })
  const initial = useRef<Set<string>>(undefined)
  const [pending, queue] = useState<SessionEvent[]>([])
  useWanted('endedOutside', (x) => queue((old) => [...old, x]))
  useEffect(() => {
    const now = { list, ready, outside, seen }
    if (ready) initial.current ??= new Set(list.map((x) => x.id))
    const events = transitions(previous.current, now, initial.current)
    previous.current = now
    if (events.length) queue((old) => [...old, ...events])
  }, [list, ready, outside, seen])
  const { agent: id, resumed } = pending[0] ?? {}
  const group = useMemo(
    () => pending.filter((x) => x.agent === id && x.resumed === resumed),
    [pending, id, resumed],
  )
  if (!id || paused) return null
  return (
    <AfterSession
      key={id + String(resumed)}
      ctx={ctx}
      id={id}
      events={group}
      leave={() => queue((old) => old.filter((x) => !group.includes(x)))}
    />
  )
}

function AfterSession({
  ctx,
  id,
  events,
  leave,
}: {
  ctx: Ctx
  id: string
  events: SessionEvent[]
  leave: () => void
}) {
  const resumed = events[0].resumed
  const { t } = useI18n()
  const [problem, report] = useState('')
  const [busy, wait] = useState(false)
  const [changes, set] = useState<Record<string, string>>({})
  const location = useTaskLocation(id, leave)
  const tasks = useFiles(id, 'tasks')
  const [rows, show] = useState<Task[]>([])
  const eligibleTasks = (open?: Awaited<ReturnType<typeof currentSessions>>) =>
    resumed
      ? tasks.items.filter(
          (task) => completed(task, tasks.columns) && resumedRuns(task, events, open).length,
        )
      : lastTasks(tasks.items, tasks.columns, events, open ?? [])
  // A task can have gained a link on disk since this project was last on screen.
  useEffect(() => {
    if (!location) return
    if (location.mode === 'off') return leave()
    let cancelled = false
    async function check() {
      await tasks.load()
      if (cancelled) return
      const linked = eligibleTasks()
      if (!linked.length) return leave()
      const live = await currentSessions(id)
      if (cancelled) return
      const eligible = eligibleTasks(live)
      if (eligible.length) show(eligible)
      else leave()
    }
    void check().catch((e) => {
      if (cancelled) return
      ctx.fail(e)
      leave()
    })
    return () => {
      cancelled = true
    }
  }, [tasks, location, events])
  if (!rows.length) return null
  function chosen(task: Task) {
    if (changes[task.name]) return changes[task.name]
    if (!resumed) return task.state
    const next = !tasks.blocked(task).length && tasks.columns.find((c) => c.stage === 'in-progress')
    return (next || tasks.columns.find((c) => c.stage === 'todo' && c.id !== unplaced.id) || unplaced)
      .id
  }
  const edits = rows
    .map((before) => ({ before, state: chosen(before) }))
    .filter(({ before, state }) => state !== before.state)
  async function save() {
    wait(true)
    try {
      await tasks.load()
      const live = await currentSessions(id)
      const eligible = eligibleTasks(live)
      const drafts: Task[] = []
      for (const { before, state } of edits) {
        const task = eligible.find((x) => x.name === before.name)
        if (!task || task.state !== before.state) return report(t('tasks.statusChanged'))
        if (resumed && columnOf(tasks.columns, state).stage === 'done')
          return report(t('tasks.statusChanged'))
        const problem = statusProblem(tasks, task, state, t)
        if (problem) return report(problem)
        drafts.push(
          resumed ? reopenTask(task, state, resumedRuns(task, events, live)) : { ...task, state },
        )
      }
      tasks.putMany(drafts)
      await tasks.flush()
      if (!tasks.error) leave()
    } catch {
      report(t('tasks.checkSessionsFailed'))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      name="ftModal ftAfterSession"
      title={t(resumed ? 'tasks.reopenLinked' : 'tasks.lastSession', { count: rows.length })}
      close={leave}
      busy={busy}
      instead
    >
      <small>
        {ctx.db.agents.find((a) => a.id === id)?.name} · {events.map((s) => s.title).join(', ')}
      </small>
      <p>{t(resumed ? 'tasks.sessionResumed' : 'tasks.updateStatus')}</p>
      <FileProblem files={tasks} />
      {rows.map((task) => (
        <div className="ftBetween" key={task.name}>
          <strong>{title(task)}</strong>
          <StatusSelect
            columns={
              resumed
                ? tasks.columns.filter((c) => c.stage !== 'done' || c.id === task.state)
                : tasks.columns
            }
            task={task}
            value={chosen(task)}
            disabled={busy}
            select={(state) => {
              report('')
              set({ ...changes, [task.name]: state })
            }}
          />
        </div>
      ))}
      {problem && (
        <p className="ftProblem" role="alert">
          {problem}
        </p>
      )}
      <div className="ftActions">
        <button className="btn ghost" disabled={busy} onClick={leave}>
          {t(resumed ? 'tasks.keepDone' : 'tasks.keepStatus')}
        </button>
        <button
          className="btn primary"
          disabled={busy || !!tasks.error || !edits.length}
          onClick={save}
        >
          {t(resumed ? 'tasks.reopen' : 'common.save')}
        </button>
      </div>
    </Modal>
  )
}
