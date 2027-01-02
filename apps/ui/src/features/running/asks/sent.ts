import { useSyncExternalStore } from 'react'
import { dropDraft } from './model'

// Running and Sessions can each still have the previous picture after an answer.
let sent = new Set<string>()
const listeners = new Set<() => void>()
function subscribe(change: () => void) {
  listeners.add(change)
  return () => listeners.delete(change)
}
export const useSent = () => useSyncExternalStore(subscribe, () => sent)

export function answered(id: string) {
  dropDraft(id)
  if (sent.has(id)) return
  sent = new Set(sent).add(id)
  listeners.forEach((change) => change())
  // Offer it again if the client still asks after the next few refreshes.
  setTimeout(() => {
    sent = new Set(sent)
    sent.delete(id)
    listeners.forEach((change) => change())
  }, 10000)
}
