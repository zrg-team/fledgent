import { useEffect, useRef, useState } from 'react'

/** A project that is read for the first time has more to tell after this long. */
const soon = 90

/**
 * What a question finds while somebody is typing. The last answer stays until the next one is here,
 * so the list does not flicker. Each question has a `name`, and without one nothing is asked. `wait`
 * is for questions that cost something: the next letter mostly comes sooner.
 */
export function useTyped<T>(
  name: string | undefined,
  ask: () => Promise<T>,
  { wait = 0, again }: { wait?: number; again?: (answer: T) => boolean } = {},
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
  return {
    value: name === undefined ? undefined : found?.value,
    /** What is shown is still about an earlier text, or there is nothing yet. */
    asking: name !== undefined && found?.of !== name,
  }
}
