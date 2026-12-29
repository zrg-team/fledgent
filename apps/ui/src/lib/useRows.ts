import { useLayoutEffect, useReducer, useRef } from 'react'
import { flushSync } from 'react-dom'
import { type Guess, Rows } from './rows'

/**
 * A long list of which only the visible rows are drawn, see rows.ts. The page puts `setBox` on
 * what scrolls and `setList` on what has the rows, with an empty element before and after them.
 */
export function useRows(
  /** One for each row. The same list must be the same object. */
  keys: readonly string[],
  guess: Guess,
  {
    end = false,
    changed,
  }: {
    end?: boolean
    /** Other rows can be seen now, or the size has changed. */
    changed?: (rows: Rows) => void
  } = {},
) {
  const [, again] = useReducer((n: number) => n + 1, 0)
  const ref = useRef<Rows>(undefined)
  const rows = (ref.current ??= new Rows((now) => (now ? flushSync(again) : again()), end))
  rows.set(keys, guess)
  const tell = useRef(changed)
  tell.current = changed
  useLayoutEffect(() => rows.watch(() => tell.current?.(rows)), [])
  useLayoutEffect(() => {
    rows.drawn()
    tell.current?.(rows)
  })
  return rows
}
