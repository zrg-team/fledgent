import type { Translator } from '@fledgent/i18n'
import { live, terminal } from '../../services/api'
import { dialog } from './dialog'
import { folderProblem } from './location'
import { columnOf, resolve, taskId, type Source, type Task } from './model'
import type { Folder } from './store'
import { linkedSessions, openSessions, questionIndex, resting } from './taskSessions'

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
  const problem = statusProblem(tasks, task, state, t)
  if (problem) return alert(problem)
  if (!task.runs.length || columnOf(tasks.columns, state).stage !== 'done') return apply(task)
  let open: Source[], asks: ReturnType<typeof questionIndex>
  try {
    const [sessions, snapshot] = await Promise.all([currentSessions(tasks.id), live(tasks.id)])
    open = sessions
    asks = questionIndex(open, snapshot.sessions)
  } catch {
    return alert(t('tasks.checkSessionsFailed'))
  }
  const current = tasks.get(task.name)
  if (!current || current.state !== task.state || columnOf(tasks.columns, state).stage !== 'done')
    return alert(t('tasks.statusChanged'))
  const changed = statusProblem(tasks, current, state, t)
  if (changed) return alert(changed)
  const linked = linkedSessions(current, open)
  if (asks(current).length) return alert(t('tasks.answerFirst'))
  // A stored session can be known to be running even when its window isn't available here.
  if (
    linked.some((s) => !resting(s)) ||
    (sources && current.runs.some((r) => resolve(sources, r)?.stored?.runs))
  )
    return alert(t('tasks.finishOrStopTheActive'))
  if (!linked.length) return apply(current)
  dialog({ view: 'finish', tasks, task: current, state, sessions: linked, apply })
}

/** Stop requests return before the clients have exited. Only commit after the last one leaves. */
export async function finishSessions(id: string, task: Task, confirmed: Source[]) {
  const [open, snapshot] = await Promise.all([currentSessions(id), live(id)])
  const linked = linkedSessions(task, open)
  if (questionIndex(linked, snapshot.sessions)(task).length) return false
  if (linked.some((s) => !resting(s) || !confirmed.some((x) => x.id === s.id))) return false
  await Promise.all(linked.map((s) => terminal.stop(s.id)))
  const until = Date.now() + 6000
  while (Date.now() < until) {
    const here = await terminal.list()
    if (linked.every((s) => !here.some((x) => x.id === s.id && !x.ended)))
      return !linkedSessions(task, await currentSessions(id)).length
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return false
}
