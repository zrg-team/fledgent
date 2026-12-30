import type { LiveDone, LiveOf } from '@fledgent/contracts'
import { startTransition, useEffect, useMemo, useRef, useState } from 'react'
import { share } from '../../lib/share'
import { unseen } from '../../lib/sight'
import { useShared } from '../../lib/useSteady'
import { running } from '../../services/api'
import { usualOf, type Usual } from './effort'
import type { Kept, Session, Sign } from './model'

/** The figures change slowly. A long log is read in parts, and the next one comes at once. */
const near = 4000
const soon = 250
/** The last answer failed. */
const later = 15000
/** From here on its client will soon sum up what was said. */
const full = 0.9

const nameOf = (s: { client: string; key: string | null }) => s.client + ':' + s.key
export const ofSession = (s: Kept): LiveOf[] =>
  s.key ? [{ client: s.client, key: s.key, ...(!s.ended && { runs: true }) }] : []

type State = {
  id: string
  /** Also those that have ended, because the page shows them for a moment. */
  all: Map<string, LiveDone>
  /** Everybody whose log was read to its end, or who has none. */
  read: Set<string>
}
/** Adds to each session what its log says about the work in it. It rests while the window is hidden. */
export function useWork(id: string, kept: Kept[] | undefined) {
  const [state, set] = useState<State>()
  const here = useRef<LiveOf[]>([])
  here.current = (kept ?? []).filter((s) => !s.ended).flatMap(ofSession)
  // A new session is asked about at once.
  const names = here.current.map(nameOf).join(' ')
  useEffect(() => {
    if (!names) return
    let timer = 0,
      stopped = false,
      asking = false
    async function next() {
      clearTimeout(timer)
      if (asking) return
      asking = true
      let wait = near
      if (!unseen())
        try {
          const asked = here.current
          const { sessions, more } = await running.work(id, asked)
          if (stopped) return
          if (more) wait = soon
          startTransition(() =>
            set((old) => {
              const same = old?.id === id ? old : undefined
              const all = new Map(same?.all),
                read = new Set(same?.read)
              sessions.forEach((done, i) => {
                const name = nameOf(asked[i]!)
                if (done) all.set(name, share(all.get(name), done))
                if (done || !more) read.add(name)
              })
              return { id, all, read }
            }),
          )
        } catch {
          wait = later
          // Without the figures the page still shows everything else.
          if (!stopped)
            set((old) => ({
              ...{ id, all: old?.id === id ? old.all : new Map() },
              read: new Set(here.current.map(nameOf)),
            }))
        }
      asking = false
      if (!stopped) timer = window.setTimeout(next, wait)
    }
    const seen = () => {
      if (!unseen()) void next()
    }
    void next()
    document.addEventListener('visibilitychange', seen)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [id, names])

  const sessions = useMemo(() => {
    const known = state?.id === id ? state : undefined
    return kept?.map((s): Session => {
      const done = known?.all.get(nameOf(s))
      const signs: Sign[] = [...(done?.signs ?? [])]
      const share = s.window ? s.context / s.window : 0
      if (share >= full) signs.push({ kind: 'full', share })
      return {
        ...{ ...s, signs, files: done?.files ?? [] },
        work: done?.work ?? null,
        reading: !!s.key && !known?.read.has(nameOf(s)),
      }
    })
  }, [state, id, kept])
  return useShared(sessions)
}

/** What is usual in a project. Undefined until it is known. */
export function useUsual(id: string): Usual | undefined {
  const [state, set] = useState<{ id: string; usual: Usual }>()
  useEffect(() => {
    let left = false
    const keep = (usual: Usual) => !left && set({ id, usual })
    running.usual(id).then(
      (last) => keep(usualOf(last.sessions)),
      () => keep(usualOf([])),
    )
    return () => {
      left = true
    }
  }, [id])
  return state?.id === id ? state.usual : undefined
}
