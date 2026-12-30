import { useSyncExternalStore } from 'react'
import { save, saved } from '../../lib/saved'
import { trays } from '../../services/api'

const place = 'fledgent-tray'
let on = saved(place) !== 'no'
const watchers = new Set<() => void>()
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}

/** Whether there is an icon, which also wants news while nobody looks at the page. */
export const trayOn = () => trays.able && on
export const useTrayOn = () => useSyncExternalStore(watch, trayOn)
export function setTray(next: boolean) {
  on = next
  save(place, on ? 'yes' : 'no')
  if (!on) void trays.end().catch(() => {})
  for (const w of watchers) w()
}
