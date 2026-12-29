import type { Route } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import type { ListState } from '../../lib/useAsk'

/** How a server is doing for this agent. Each one has a result_ and a why_ text. */
export type Standing =
  | 'works'
  | 'checking'
  | 'unchecked'
  | 'failed'
  | 'locked'
  | 'broken'
  | 'off'
  | 'approve'
  | 'unavailable'

export function standingOf(r: Route, state: ListState | undefined, { db }: Ctx): Standing {
  if (!r.enabled) return r.issue ? 'unavailable' : r.projectFile ? 'approve' : 'off'
  if (r.issue) return 'broken'
  if (r.origin === 'builtin') return 'works'
  if (state?.asking) return 'checking'
  if (r.locked && !db.vault?.unlocked) return 'locked'
  if (state?.problem) return 'failed'
  return r.tools ? 'works' : 'unchecked'
}

const bad: Standing[] = ['failed', 'locked', 'broken']
export const needsLook = (s: Standing) => bad.includes(s)
export const toneOf = (s: Standing) => (needsLook(s) ? 'warn' : s === 'works' ? 'good' : undefined)
/** Only these can be started. Built-in servers are part of the app and always answer. */
export const canAsk = (r: Route, s: Standing) =>
  r.enabled && r.origin !== 'builtin' && s !== 'broken' && s !== 'locked'
