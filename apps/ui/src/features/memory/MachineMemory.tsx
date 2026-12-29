import type { AppCtx } from '../../app/context'
import { MemoryPage } from './MemoryPage'
import { useHere } from './useHere'

/** What the agents of this computer remember, in all projects together. */
export function MachineMemory({ ctx }: { ctx: AppCtx }) {
  return <MemoryPage ctx={ctx} here={useHere()} />
}
