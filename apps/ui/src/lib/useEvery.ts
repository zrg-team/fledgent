import { useEffect, useRef } from 'react'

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
      if (!document.hidden)
        try {
          await latest.current(() => !stopped)
        } catch {
          // The next question can have an answer again.
        }
      asking = false
      if (!stopped) timer = window.setTimeout(next, pace)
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
  }, [pace, about])
}
