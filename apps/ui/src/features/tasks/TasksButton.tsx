import { part } from '../../lib/part'

/** The tasks that a session belongs to. They are read only when a session is open. */
export const TasksButton = part(() => import('./SessionTasks').then((m) => m.SessionTasks))
