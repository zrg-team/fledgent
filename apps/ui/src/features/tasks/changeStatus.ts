import type { Translator } from '@fledgent/i18n'
import { want } from '../../lib/wanted'
import { live, running, terminal } from '../../services/api'
import { dialog } from './dialog'
import { folderProblem } from './location'
import { columnOf, reference, taskId, type Source, type Task } from './model'
import type { Folder } from './store'
import {
  confirmedSessions,
  finishList,
  linkedSessions,
  openSessions,
  type FinishSession,
} from './taskSessions'

type Tasks = Folder<'tasks'>

export async function currentSessions(id: string) {
  // The terminal inside Manage only sees the selected session. Check the whole project.
  const [here, outside] = await Promise.all([terminal.list(), terminal.outside()])
  return openSessions(id, here, outside)
}

export function statusProblem(tasks: Tasks, task: Task, state: string, t: Translator) {
  if (tasks.error) return folderProblem(tasks.error, t)
  const column = tasks.columns.find((c) => c.id === state)
  if (!column) return t('tasks.statusChanged')
  const lock = column.stage !== 'todo' && tasks.blocked(task)[0]
  return lock ? t('tasks.finish') + taskId(lock) + ' ' + t('tasks.first') : ''
}

/** Board moves, the editor and linked tasks all ask before ending the same set of sessions. */
export async function changeStatus(
  tasks: Tasks,
  task: Task,
  state: string,
  t: Translator,
  alert: (message: string) => void,
  apply: (current: Task) => void,
  sources?: Source[],
) {
  function check(current: Task) {
    if (
      !tasks.error &&
      tasks.columns.some((c) => c.id === state && c.stage !== 'todo') &&
      tasks.blocked(current).length
    ) {
      dialog({
        view: 'blockers',
        id: tasks.id,
        task: current.name,
        retry: (latest) => {
          if (latest.state !== current.state) return alert(t('tasks.statusChanged'))
          void changeStatus(tasks, latest, state, t, alert, apply, sources)
        },
      })
      return true
    }
    const problem = statusProblem(tasks, current, state, t)
    if (problem) alert(problem)
    return !!problem
  }
  if (check(task)) return
  if (!task.runs.length || columnOf(tasks.columns, state).stage !== 'done') return apply(task)
  const activity = await Promise.all([currentSessions(tasks.id), live(tasks.id)]).catch(() => undefined)
  if (!activity) return alert(t('tasks.checkSessionsFailed'))
  const [open, snapshot] = activity
  const current = tasks.get(task.name)
  if (!current || current.state !== task.state || columnOf(tasks.columns, state).stage !== 'done')
    return alert(t('tasks.statusChanged'))
  if (check(current)) return
  const sessions = finishList(current, open, snapshot.sessions, sources)
  if (!sessions.length) return apply(current)
  dialog({ view: 'finish', tasks, task: current, state, sessions, apply })
}

/** Stop requests return before the clients have exited. Only commit after the last one leaves. */
export async function finishSessions(id: string, task: Task, confirmed: FinishSession[]) {
  const [open, snapshot] = await Promise.all([currentSessions(id), live(id)])
  const linked = finishList(task, open, snapshot.sessions)
  if (!confirmedSessions(linked, confirmed)) return linked
  const results = await Promise.allSettled(
    linked.map(async (s) => {
      if (!s.outside) {
        await terminal.stop(s.id)
        return
      }
      await running.endSession(id, s.client, s.outside.key)
      want('endedOutside', { agent: id, ...reference(s) })
    }),
  )
  const failed = results.some((r) => r.status === 'rejected')
  const until = Date.now() + 6000
  while (true) {
    const remaining = linkedSessions(task, await currentSessions(id))
    if (!remaining.length) return
    if (failed || Date.now() >= until || remaining.some((s) => !linked.some((x) => x.id === s.id)))
      return finishList(task, remaining, (await live(id)).sessions)
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}
