import type { Live } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useShared } from '../../lib/useSteady'
import { runsOf } from '../overview/model'

/** Include newly launched terminals even before the live scanner sees their sessions. */
export function useProjectRuns(ctx: Ctx, live?: Live) {
  const here = ctx.terminals.list.filter((x) => x.agent === ctx.a.id && !x.ended)
  return useShared(live && runsOf(live, here))
}
