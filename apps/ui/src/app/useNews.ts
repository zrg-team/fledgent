import type { Live } from '@fledgent/contracts'
import { useEffect, useRef } from 'react'

/**
 * Tells when the sessions of an agent are worth reading again: one has ended or finished its
 * work, or the user opens a page that lives from them, `watching`. This is why the app can leave
 * them alone for the rest of the time.
 */
export function useNews(id: string, live: Live | undefined, watching: string, tell: () => void) {
  const last = useRef<{ id: string; busy: Set<string> }>(undefined)
  useEffect(() => {
    if (watching) tell()
  }, [id, watching, tell])
  useEffect(() => {
    if (!live) return
    // What Fledgent asks a client itself is never saved as a session.
    const own = new Set(live.runs.map((run) => run.id))
    const works = live.sessions.filter((s) => s.state === 'working' && !own.has(s.id))
    const busy = new Set(works.map((s) => s.id))
    const before = last.current
    last.current = { id, busy }
    if (before?.id === id && [...before.busy].some((x) => !busy.has(x))) tell()
  }, [id, live, tell])
}
