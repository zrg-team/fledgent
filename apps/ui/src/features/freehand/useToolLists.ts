import { useEffect } from 'react'
import type { Ctx } from '../../app/context'
import { toolCount } from '../../lib/toolCount'
import { atOnce, useAsk } from '../../lib/useAsk'

export { listState, type ListState } from '../../lib/useAsk'

/**
 * Asks every server that is on for its tools, once, because the totals need them. No tool is
 * called. A server with a locked key waits until the vault is open.
 */
export function useToolLists(ctx: Ctx) {
  const { lists, ask } = useAsk(ctx)
  const { a, db } = ctx
  const routes = a.freehand?.routes,
    unlocked = !!db.vault?.unlocked

  useEffect(() => {
    const busy = Object.values(lists).filter((x) => x.asking).length
    routes
      ?.filter((r) => r.enabled && !r.issue && toolCount(r) === undefined && !(r.key in lists))
      .filter((r) => !r.locked || unlocked)
      .slice(0, atOnce - busy)
      .forEach((r) => void ask(r.key))
  }, [routes, lists, unlocked])
  return { lists, ask }
}
