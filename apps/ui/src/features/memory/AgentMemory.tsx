import { useMemo } from 'react'
import type { Ctx } from '../../app/context'
import { clientsHere } from '../../lib/here'
import { useGuides } from '../guides/useGuides'
import { MemoryPage } from './MemoryPage'

/** What the agents remember about one project. */
export function AgentMemory({ ctx }: { ctx: Ctx }) {
  const { a } = ctx
  const here = useMemo(() => clientsHere(a), [a.available])
  const guides = useGuides(a.id, a.version)
  return <MemoryPage key={a.id} ctx={ctx} here={here} project={{ ctx, guides }} />
}
