import { useSyncExternalStore } from 'react'
import type { Handoff, Run } from './model'

export type Dialog = {
  id: string
  view: 'library' | 'compose' | 'read' | 'link' | 'run' | 'launch' | 'connect' | 'assign'
  task?: string
  raw?: boolean
  note?: string
  /** Keep the exact preview the user opened through review, draft and launch. */
  preview?: Handoff
  run?: Run
}
let shown: Dialog | undefined
const observers = new Set<() => void>()
export function dialog(value?: Dialog) {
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
