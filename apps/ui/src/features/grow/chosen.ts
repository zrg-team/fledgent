import { useSyncExternalStore } from 'react'

/** What the user has just chosen, until the request for it has ended. Every switch for it shows it. */
const chosen = new Map<string, boolean>()
const listeners = new Set<() => void>()
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export function useChosen(key: string) {
  const now = useSyncExternalStore(listen, () => chosen.get(key))
  function choose(value: boolean | undefined) {
    if (value === undefined) chosen.delete(key)
    else chosen.set(key, value)
    for (const tell of listeners) tell()
  }
  return [now, choose] as const
}
