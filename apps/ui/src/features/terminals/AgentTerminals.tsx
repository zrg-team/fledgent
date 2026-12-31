import type { Ctx } from '../../app/context'
import { useTransferredChat } from '../team/store'
import { useOwn } from './own'
import { Terminals } from './Terminals'

/** The sessions of one project: in the app, in other windows, and all earlier ones. */
export function AgentTerminals({ ctx }: { ctx: Ctx }) {
  useTransferredChat(ctx)
  return (
    <div className="tmMain">
      <Terminals ctx={useOwn(ctx)} agent={ctx.a.id} />
    </div>
  )
}
