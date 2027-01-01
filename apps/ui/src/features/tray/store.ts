import { useSyncExternalStore } from 'react'
import { save, saved } from '../../lib/saved'
import { trays } from '../../services/api'

/** The icon, its notifications and what happens at sign-in. */
export type Choice = 'tray' | 'notify' | 'login' | 'iconOnly'
const place = (what: Choice) => 'fledgent-' + what
let now: Record<Choice, boolean> = {
  tray: saved(place('tray')) !== 'no',
  notify: saved(place('notify')) !== 'no',
  // Nothing starts by itself before the user wants it.
  login: saved(place('login')) === 'yes',
  // The old mini preference was for manual opens. Keep existing logins quiet by default.
  iconOnly: saved(place('iconOnly')) !== 'no',
}
const watchers = new Set<() => void>()
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}

/** Whether there is an icon, which also wants news while nobody looks at the page. */
export const trayOn = () => trays.able && now.tray
const snapshot = () => now
export const useTrayChoices = () => useSyncExternalStore(watch, snapshot, snapshot)
/** Undefined until the user has chosen. Another window of the app can know it. */
export const startChoices = () => ({
  login: saved(place('login')) ? now.login : undefined,
  iconOnly: now.login ? now.tray && now.iconOnly : undefined,
})
export function choose(what: Choice, on: boolean) {
  now = { ...now, [what]: on }
  save(place(what), on ? 'yes' : 'no')
  if (!now.tray) void leave().catch(() => {})
  for (const w of watchers) w()
}
/** Without the icon, the helper only needs the sign-in choice. No menu or session updates. */
async function leave() {
  const start = startChoices()
  try {
    if (start.login !== undefined) await trays.tell(start)
  } finally {
    // A second click can turn the icon back on while the helper starts.
    if (!now.tray) await trays.end()
  }
}
