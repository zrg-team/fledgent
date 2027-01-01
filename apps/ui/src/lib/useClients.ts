import type { Client, View } from '@fledgent/contracts'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { machineInfo } from '../services/api'
import { clientsHere } from './here'

let found: View['available']
const waiting = new Set<() => void>()

/** Every answer about this computer comes here, so that all lists change at once. */
export function foundHere(next: View['available']) {
  if (!next || next === found) return
  found = next
  for (const tell of waiting) tell()
}
function listen(tell: () => void) {
  waiting.add(tell)
  return () => void waiting.delete(tell)
}

/** `clientsHere` for a page that is about the whole computer. */
export function useClients(also: readonly (Client | undefined)[] = []): Client[] {
  const available = useSyncExternalStore(listen, () => found)
  // With a project, its state has already said it.
  useEffect(() => {
    if (!found)
      machineInfo()
        .then((m) => foundHere(m.clients))
        .catch(() => {})
  }, [])
  const others = also.join()
  return useMemo(() => clientsHere({ available }, also), [available, others])
}
