import { loadsOnDemand, onDemand, type Route, type View } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import type { ListState } from '../../lib/useAsk'
import { inUse } from '../../lib/ways'

/** How a server is doing for this agent. Each one has a result_ and a why_ text. */
export type Standing =
  | 'works'
  | 'checking'
  | 'unchecked'
  | 'failed'
  | 'locked'
  | 'broken'
  | 'bound'
  | 'own'
  | 'off'
  | 'approve'
  | 'unavailable'

/** The switch of a server from a client is only about its own sessions, until it is shared. */
export const isOwn = (a: View, r: Route) => r.used !== undefined && onDemand(a) !== 'chosen'
export function standingOf(r: Route, state: ListState | undefined, { a, db }: Ctx): Standing {
  if (!inUse(a, r)) {
    if (r.issue) return 'unavailable'
    // The client asks about it in its own way, unless a session only gets what everybody shares.
    if (r.used === undefined && r.native && onDemand(a) !== 'chosen') return 'own'
    return r.projectFile ? 'approve' : 'off'
  }
  if (r.issue) return r.enabled ? 'broken' : 'own'
  if (r.bound && r.enabled && !loadsOnDemand(a)) return 'bound'
  if (r.origin === 'builtin') return 'works'
  if (state?.asking) return 'checking'
  if (r.locked && !db.vault?.unlocked) return 'locked'
  if (state?.problem) return 'failed'
  return r.tools ? 'works' : r.enabled ? 'unchecked' : 'own'
}

const bad: Standing[] = ['failed', 'locked', 'broken', 'bound']
export const needsLook = (s: Standing) => bad.includes(s)
export const toneOf = (s: Standing) => (needsLook(s) ? 'warn' : s === 'works' ? 'good' : undefined)
/** Only these can be started. Built-in servers are part of the app and always answer. */
export const canAsk = (r: Route, s: Standing) =>
  (r.enabled || !!r.used) &&
  !r.issue &&
  r.origin !== 'builtin' &&
  !['off', 'locked', 'bound'].includes(s)
