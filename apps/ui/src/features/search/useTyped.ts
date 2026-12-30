import { useEffect, useRef, useState } from 'react'

/** A project that is read for the first time has more to tell after this long. */
const soon = 90

/**
 * What a question finds while somebody is typing. With `keep` the last answer stays until the next one
 * is here. Each question has a `name`, and without one nothing is asked. `wait`
 * is for questions that cost something: the next letter mostly comes sooner.
 */
export function useTyped<T>(
  name: string | undefined,
  ask: () => Promise<T>,
  { wait = 0, again, keep }: { wait?: number; again?: (answer: T) => boolean; keep?: boolean } = {},
) {
  const [found, set] = useState<{ of: string; value?: T }>()
  const latest = useRef({ ask, again })
  latest.current = { ask, again }
  useEffect(() => {
    if (name === undefined) return set(undefined)
    let timer = 0,
      stopped = false
    async function look() {
      const value = await latest.current.ask().catch(() => undefined)
      if (stopped) return
      set({ of: name!, value })
      if (value !== undefined && latest.current.again?.(value)) timer = window.setTimeout(look, soon)
    }
    timer = window.setTimeout(look, wait)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [name, wait])
  const asking = name !== undefined && found?.of !== name
  return { value: name === undefined || (asking && !keep) ? undefined : found?.value, asking }
}
