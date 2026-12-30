import { useSyncExternalStore } from 'react'
import { save, saved } from '../../lib/saved'
import { trays } from '../../services/api'

/** The icon itself, its notifications, and whether it starts alone: together with the computer, and when
 * somebody opens the app. */
export type Choice = 'tray' | 'notify' | 'login' | 'mini'
const place = (what: Choice) => 'fledgent-' + what
let now: Record<Choice, boolean> = {
  tray: saved(place('tray')) !== 'no',
  notify: saved(place('notify')) !== 'no',
  // Nothing starts by itself before the user wants it.
  login: saved(place('login')) === 'yes',
  mini: saved(place('mini')) === 'yes',
}
const watchers = new Set<() => void>()
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}

/** Whether there is an icon, which also wants news while nobody looks at the page. */
export const trayOn = () => trays.able && now.tray
export const useTrayChoices = () => useSyncExternalStore(watch, () => now)
/** Undefined until the user has chosen. Another window of the app can know it. */
const known = (what: Choice) => (saved(place(what)) ? now[what] : undefined)
export const startChoices = () => ({ login: known('login'), mini: known('mini') })
export function choose(what: Choice, on: boolean) {
  now = { ...now, [what]: on }
  save(place(what), on ? 'yes' : 'no')
  if (!now.tray) void leave().catch(() => {})
  for (const w of watchers) w()
}
/** Without the icon there is nothing to start. It comes back together with the icon. */
async function leave() {
  if (now.login || now.mini) await trays.tell({ login: false, mini: false })
  await trays.end()
}
