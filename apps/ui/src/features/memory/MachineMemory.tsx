import type { AppCtx } from '../../app/context'
import { useClients } from '../../lib/useClients'
import { MemoryPage } from './MemoryPage'

/** What the agents of this computer remember, in all projects together. */
export function MachineMemory({ ctx }: { ctx: AppCtx }) {
  return <MemoryPage ctx={ctx} here={useClients()} />
}
