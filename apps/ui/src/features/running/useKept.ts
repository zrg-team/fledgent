import type { Live } from '@fledgent/contracts'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { keepEnded, type Kept } from './model'

/** Always show processes, sessions and worktrees from the same scan. Only a committed
 * picture can supply ended rows to the next one, even if React interrupted an update. */
export function useKept(live: Live | undefined) {
  const previous = useRef<Kept[]>([])
  const sessions = useMemo(() => live && keepEnded(previous.current, live), [live])
  useLayoutEffect(() => {
    previous.current = sessions ?? []
  }, [sessions])
  return sessions
}
