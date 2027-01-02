import { useSyncExternalStore } from 'react'
import type { Handoff, Run, Task } from './model'
import type { FinishSession } from './taskSessions'
import type { Folder } from './store'

export type Dialog = {
  id: string
  column?: string
  includeSessions?: boolean
  retry?: (latest: Task) => void
  view: 'blockers' | 'library' | 'compose' | 'read' | 'link' | 'run' | 'launch' | 'connect' | 'assign'
  task?: string
  raw?: boolean
  note?: string
  /** Keep the exact preview the user opened through review, draft and launch. */
  preview?: Handoff
  run?: Run
}
export type Finish = {
  view: 'finish'
  tasks: Folder<'tasks'>
  task: Task
  state: string
  sessions: FinishSession[]
  apply: (current: Task) => void
}
let shown: Dialog | Finish | undefined
const observers = new Set<() => void>()
export function dialog(value?: Dialog | Finish) {
  shown = value
  observers.forEach((fn) => fn())
}
export const close = () => dialog()
const listen = (fn: () => void) => {
  observers.add(fn)
  return () => {
    observers.delete(fn)
  }
}
export const useDialog = () => useSyncExternalStore(listen, () => shown)
