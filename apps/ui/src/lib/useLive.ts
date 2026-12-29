import type { Live } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useState } from 'react'
import { live as look } from '../services/api'

/** On its own page every tool call should show. Elsewhere only the number in the tab changes. */
const near = 1500
const far = 10000

export type LiveState = { live?: Live; problem?: Text }

/** Follows what runs in the folder of an agent. It rests while the window is hidden. */
export function useLive(id: string | undefined, watching: boolean): LiveState {
  const [state, set] = useState<LiveState & { id?: string }>({})
  useEffect(() => {
    if (!id) return
    let timer = 0,
      stopped = false,
      asking = false
    async function next() {
      clearTimeout(timer)
      if (asking) return
      asking = true
      if (!document.hidden)
        try {
          const live = await look(id!)
          if (!stopped) set({ id, live })
        } catch (e) {
          // The last picture stays, with the reason why it stands still.
          if (!stopped)
            set((old) => ({
              ...(old.id === id ? old : { id }),
              problem: toText(e),
            }))
        }
      asking = false
      if (!stopped) timer = window.setTimeout(next, watching ? near : far)
    }
    const seen = () => {
      if (!document.hidden) void next()
    }
    void next()
    document.addEventListener('visibilitychange', seen)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [id, watching])
  return state.id === id ? state : {}
}
