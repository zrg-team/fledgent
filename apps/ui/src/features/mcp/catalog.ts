import type { Route } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'

/** What needs an answer before it happens. */
export type Dialog = 'add' | 'edit' | 'remove' | 'forget'

export type DialogProps = {
  ctx: Ctx
  chosen: Route
  close: () => void
}
