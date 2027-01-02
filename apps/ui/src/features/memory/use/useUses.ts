import type { MemoryUses } from '@fledgent/contracts'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useEvery } from '../../../lib/useEvery'
import { memory } from '../../../services/api'
import { together } from '../model'
import { looksAlike, ready, type Used } from './model'

/** Sessions open memories all the time, but nobody has to see that at once. */
const again = 20000
/** While the logs are read for the first time, there is something new all the time. */
const soon = 1200
/** Before anything is known, the map waits for it. In a small project that is only a moment. */
const atOnce = 250
/** The map does not wait any longer than this for the numbers, and a little longer for a first count. */
const patience = { known: 1500, counted: 2500 }

/** The last answers. A page that was open before is there at once. */
const known = new Map<string, MemoryUses>()
/** Where the logs are read for the first time. Other numbers were kept, and hardly change any more. */
const counted = new Set<string>()
const listeners = new Set<() => void>()
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/**
 * How the sessions use the memories of a place, or of all of them `together`. `used` has the newest
 * numbers. `calm` is for what is arranged by them, like the map and the order of the list: it stays as it
 * is while the logs are read, and after that until somebody would see a difference. `settled` says that
 * it is known, or that it takes too long to wait for it.
 */
export function useUses(of: string | undefined): { used?: Used; calm?: Used; settled: boolean } {
  const value = useSyncExternalStore(listen, () => known.get(of ?? '')),
    reading = !!value && value.reading !== null,
    first = of !== undefined && counted.has(of)
  const [late, setLate] = useState<string>()
  useEvery(
    of === undefined ? 0 : !reading ? again : value.list.length ? soon : atOnce,
    'uses ' + of,
    async (current) => {
      if (of === undefined) return
      try {
        const next = await memory.uses(of === together ? undefined : of, known.get(of)?.rev)
        if (next) {
          if (next.reading === null) counted.delete(of)
          else if (!known.has(of) && !next.list.length) counted.add(of)
          known.set(of, next)
        } else if (known.has(of)) return
      } catch {
        // The page is complete without the numbers.
        if (current()) setLate(of)
        return
      }
      for (const tell of listeners) tell()
    },
  )
  useEffect(() => {
    const timer = setTimeout(() => setLate(of), first ? patience.counted : patience.known)
    return () => clearTimeout(timer)
  }, [of, first])
  const used = useMemo(() => value && ready(value), [value]),
    shown = useRef<{ of?: string; used?: Used }>({})
  if (shown.current.of !== of) shown.current = { of }
  const { used: last } = shown.current
  // A first count gets its turn when it is complete, or after a while with what is known by then.
  if (used && (last ? !reading && !looksAlike(last, used) : used.list.length && (!first || late === of)))
    shown.current.used = used
  return {
    used,
    calm: shown.current.used,
    settled: !!shown.current.used || (!!value && !reading) || late === of,
  }
}
