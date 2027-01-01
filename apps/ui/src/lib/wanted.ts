import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Run } from '../features/tasks/model'
import type { Find } from '../features/terminals/find'

/** What the search of the app leads to: one entry of a page, by its key or its ID. */
export type Wanted = {
  /** A session ended from Running, in a terminal outside Fledgent. */
  endedOutside: Run & { agent: string }
  skill: string
  server: string
  rule: string
  command: string
  /** A project file, optionally at a source line or a heading in the rendered preview. */
  file: { project: string; path: string; line?: number; previewHash?: string }
  /** What was said in a conversation. */
  said: Find
  /** Only the sessions of this member of the team. `list` is for whoever wants to see all of them. */
  member: { id: string; list: boolean }
}
const wanted: Partial<Wanted> = {}
const listeners = new Set<() => void>()
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

export function want<K extends keyof Wanted>(what: K, which: Wanted[K]) {
  wanted[what] = which
  for (const tell of listeners) tell()
}
/** The page takes it up, at once or as soon as it is there. */
export function useWanted<K extends keyof Wanted>(what: K, take: (which: Wanted[K]) => void) {
  const which = useSyncExternalStore(listen, () => wanted[what]),
    latest = useRef(take)
  latest.current = take
  useEffect(() => {
    if (which === undefined || wanted[what] !== which) return
    delete wanted[what]
    latest.current(which as Wanted[K])
  }, [what, which])
}
