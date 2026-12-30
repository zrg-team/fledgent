import type { Progress } from '@fledgent/contracts'
import { startTransition, useEffect, useRef, useState } from 'react'
import { share } from '../../lib/share'
import { unseen } from '../../lib/sight'
import { useShared } from '../../lib/useSteady'
import { progress } from '../../services/api'
import { merge, type Started, type Work } from './model'

/** The agents also work by themselves, so the app looks now and then while it does nothing. */
const every = { busy: 300, idle: 2500 }

/** What runs now, in this window, in the background and in a terminal. */
export function useWorks(started: Started[], ended: (work: Progress) => void): Work[] {
  const [found, show] = useState<Progress[]>([])
  const last = useRef<Progress[]>([]),
    done = useRef(ended)
  done.current = ended
  const asked = started.map((s) => s.op + s.id + s.since).join()
  useEffect(() => {
    let timer = 0,
      stopped = false
    async function look() {
      // A missed reading is harmless. The request itself reports any failure.
      const now = unseen() ? undefined : await progress().catch(() => undefined)
      if (stopped) return
      if (now && (now.length || last.current.length)) {
        const gone = last.current.filter((w) => !now.some((x) => x.key === w.key))
        last.current = now
        startTransition(() => show((old) => share(old, now)))
        gone.forEach((w) => done.current(w))
      }
      const busy = asked || last.current.length
      timer = window.setTimeout(look, busy ? every.busy : every.idle)
    }
    void look()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [asked])
  return useShared(merge(found, started))
}
