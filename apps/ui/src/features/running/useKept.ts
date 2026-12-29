import type { Live } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import { keepEnded, type Kept } from './model'

/** The sessions of the newest picture, and for a moment those that just ended. */
export function useKept(live: Live | undefined) {
  const [sessions, keep] = useState<Kept[]>()
  useEffect(() => {
    if (live) keep((old) => keepEnded(old ?? [], live))
  }, [live])
  return sessions
}
