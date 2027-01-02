import type { View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { learnState, total } from '../../lib/agent'
import { demo, native } from '../../services/api'
import { grownCount } from '../grown/growing'

/** What the first page says about a project. Nothing in it is about what runs right now. */
export type Card = Pick<View, 'id' | 'name' | 'root' | 'client' | 'icon'> & {
  /** Its folder is missing. */
  gone?: boolean
  /** Absent while nobody has looked yet. That is not the same as none. */
  sessions?: number
  grown: number
  waiting: number
  learns: 'on' | 'waiting' | 'off'
  /** The IDs of the apps that it uses. */
  apps: string[]
}

export const cardOf = (a: View, t: Translator): Card => ({
  ...{ id: a.id, name: a.name, root: a.root, client: a.client, icon: a.icon },
  gone: a.folderGone,
  sessions: a.scan.at ? total(a) : undefined,
  grown: grownCount(a, t),
  waiting: a.pending.length,
  learns: learnState(a),
  apps: a.policy.apps?.map((u) => u.id) ?? [],
})

const place = 'fledgent-projects'
// In a browser, each start of the app has another address, and so a storage of its own.
const able = native && !demo
function read(): Card[] {
  try {
    const kept: unknown = able && JSON.parse(localStorage.getItem(place) ?? '[]')
    // An older or newer version of the app can have written it.
    const whole = (x: Partial<Card> | null) => x?.id && x.name && x.root && x.client && x.apps
    return Array.isArray(kept) && kept.every(whole) ? kept : []
  } catch {
    return []
  }
}
/**
 * The projects as they were the last time. The first answer can take a second while the computer is
 * busy, and until then they are in the menu and on the first page.
 */
export const lastCards = read()
export function keepCards(all: Card[]) {
  if (!able) return
  try {
    localStorage.setItem(place, JSON.stringify(all))
  } catch {
    // The next start waits for the answer.
  }
}
