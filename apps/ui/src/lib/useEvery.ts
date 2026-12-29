import { useEffect, useRef } from 'react'
import { unseen } from './sight'

/**
 * Asks again and again while the window is visible, each time after the last answer. It starts
 * anew when `about` changes, and rests without a `pace`.
 */
export function useEvery(pace: number, about: string, ask: (current: () => boolean) => Promise<void>) {
  const latest = useRef(ask)
  latest.current = ask
  useEffect(() => {
    if (!pace) return
    let timer = 0,
      stopped = false,
      asking = false
    async function next() {
      clearTimeout(timer)
      if (asking) return
      asking = true
      if (!unseen())
        try {
          await latest.current(() => !stopped)
        } catch {
          // The next question can have an answer again.
        }
      asking = false
      if (!stopped) timer = window.setTimeout(next, pace)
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
  }, [pace, about])
}
