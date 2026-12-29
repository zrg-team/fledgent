import { useSyncExternalStore } from 'react'

const heard = new Set<() => void>()
let timer = 0
function listen(change: () => void) {
  heard.add(change)
  if (heard.size === 1) timer = window.setInterval(() => heard.forEach((f) => f()), 1000)
  return () => {
    heard.delete(change)
    if (!heard.size) clearInterval(timer)
  }
}

/** The current second. All clocks on a page share one timer, so they tick together. */
export const useSecond = () => useMoment((now) => Math.floor(now / 1000) * 1000)
/**
 * Something that changes only because time goes by, such as "4 h 12 min". The part of the page is
 * drawn again when `read` says something new, and not each second.
 */
export const useMoment = <T extends string | number | boolean>(read: (now: number) => T): T =>
  useSyncExternalStore(listen, () => read(Date.now()))
