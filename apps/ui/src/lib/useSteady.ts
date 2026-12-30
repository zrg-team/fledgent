import { useRef } from 'react'
import { share } from './share'

/** A value that is worked out in each render, but stays the same object while it says the same. */
export function useShared<T>(next: T): T {
  const last = useRef(next)
  return (last.current = share(last.current, next))
}

/** The same for a long list whose entries are only compared, not looked into. */
export function useSame<T>(next: readonly T[]): readonly T[] {
  const last = useRef(next),
    old = last.current
  if (old !== next && (old.length !== next.length || next.some((x, i) => x !== old[i])))
    last.current = next
  return last.current
}

type Call = (...args: unknown[]) => unknown

/**
 * The same for an object that also has functions. Each of them stays the same one and always does what
 * the newest would do, so a part of the page that gets it is not drawn again without a reason.
 */
export function useSteady<T extends object>(next: T): T {
  const newest = useRef(next),
    calls = useRef<Record<string, Call>>({})
  newest.current = next
  const all = Object.entries(next).map(([name, value]) => {
    if (typeof value !== 'function') return [name, value]
    calls.current[name] ??= (...args) => (newest.current as Record<string, Call>)[name]!(...args)
    return [name, calls.current[name]]
  })
  return useShared(Object.fromEntries(all) as T)
}
