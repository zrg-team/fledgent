import { useEffect } from 'react'
import type { Ctx } from '../../app/context'
import { toolCount } from '../../lib/toolCount'
import { atOnce, useAsk } from '../../lib/useAsk'
import { inUse } from '../../lib/ways'

/**
 * Asks every server that is on for its tools, once, because the totals need them. No tool is called. One
 * with a locked key waits until the vault is open, and one that its client has not allowed yet stays off.
 */
export function useToolLists(ctx: Ctx) {
  const { lists, ask } = useAsk(ctx)
  const { a, db } = ctx
  const unlocked = !!db.vault?.unlocked

  useEffect(() => {
    const busy = Object.values(lists).filter((x) => x.asking).length
    a.freehand?.routes
      ?.filter((r) => inUse(a, r) && !r.issue && toolCount(r) === undefined && !(r.key in lists))
      .filter((r) => !r.locked || unlocked)
      .slice(0, atOnce - busy)
      .forEach((r) => void ask(r.key))
  }, [a, lists, unlocked])
  return { lists, ask }
}
