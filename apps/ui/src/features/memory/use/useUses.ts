import type { MemoryUses } from '@fledgent/contracts'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useEvery } from '../../../lib/useEvery'
import { memory } from '../../../services/api'
import { together } from '../model'
import { ready, type Used } from './model'

/** Sessions open memories all the time, but nobody has to see that at once. */
const again = 20000
/** While the logs are read for the first time, there is something new all the time. */
const soon = 1200
/** Before anything is known, the map waits for it. In a small project that is only a moment. */
const atOnce = 250
/** The map does not wait any longer than this for the numbers. */
const patience = 1500

/** The last answers. A page that was open before is there at once. */
const known = new Map<string, MemoryUses>()
const listeners = new Set<() => void>()
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/**
 * How the sessions use the memories of a place, or of all of them `together`. `settled` says that it is
 * known, or that it takes too long to wait for it.
 */
export function useUses(of: string | undefined): { used?: Used; settled: boolean } {
  const value = useSyncExternalStore(listen, () => known.get(of ?? '')),
    reading = !!value && value.reading !== null
  const [late, setLate] = useState<string>()
  useEvery(
    of === undefined ? 0 : !reading ? again : value.list.length ? soon : atOnce,
    'uses ' + of,
    async (current) => {
      if (of === undefined) return
      try {
        const next = await memory.uses(of === together ? undefined : of, known.get(of)?.rev)
        if (next) known.set(of, next)
        else if (known.has(of)) return
      } catch {
        // The page is complete without the numbers.
        if (current()) setLate(of)
        return
      }
      for (const tell of listeners) tell()
    },
  )
  useEffect(() => {
    const timer = setTimeout(() => setLate(of), patience)
    return () => clearTimeout(timer)
  }, [of])
  const used = useMemo(() => value && ready(value), [value])
  return { used, settled: (!!value && (!reading || value.list.length > 0)) || late === of }
}
