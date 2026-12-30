import { useSyncExternalStore } from 'react'
import { demo } from '../../services/api'
import type { Plan } from './model'

/** What the user has chosen in a setup that is not finished. What was found is looked at again. */
export type Kept = Omit<Plan, 'from' | 'name' | 'git' | 'checked' | 'done'> & { fresh?: boolean }

const place = 'fledgent-setup'
function read(): Record<string, Kept> {
  try {
    const saved: unknown = demo ? undefined : JSON.parse(localStorage.getItem(place) ?? '{}')
    return saved && typeof saved === 'object' ? { ...saved } : {}
  } catch {
    // Without it the project is as if its setup was over. The differences are on its first page.
    return {}
  }
}
/** By the ID of the project. */
const plans = read()
/** The project that the tour goes through. */
let touring = '',
  version = 0
const watchers = new Set<() => void>()
function tell() {
  version++
  for (const w of watchers) w()
}
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}
function write() {
  try {
    if (!demo) localStorage.setItem(place, JSON.stringify(plans))
  } catch {
    // It is still known until the window closes.
  }
  tell()
}

export const setups = {
  /** The setup of this project is not finished. */
  left: (id: string): Kept | undefined => plans[id],
  keep(id: string, { from, name: _, git: _git, checked: _checked, done: _done, ...plan }: Plan) {
    plans[id] = { ...plan, fresh: from.fresh }
    write()
  },
  forget(id: string) {
    if (!(id in plans)) return
    delete plans[id]
    write()
  },
  touring: () => touring,
  tour(id: string) {
    touring = id
    tell()
  },
}
/** Draws again when one of them changes. */
export function useSetups() {
  useSyncExternalStore(watch, () => version)
  return setups
}
