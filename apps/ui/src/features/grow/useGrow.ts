import type { Ctx } from '../../app/context'
import { useChosen } from './chosen'

/** What an agent can learn from without questions. */
export type From = 'sessions' | 'documents'

/** Whether the agent learns by itself, and a way to change that. */
export function useGrow({ a, send, working }: Ctx, from: From) {
  // Turning it on also learns at once, so the choice shows before the request ends.
  const [chosen, choose] = useChosen(a.id + ' ' + from)
  const on = chosen ?? !!a.grow?.[from]
  async function set(value: boolean) {
    choose(value)
    await send({
      op: 'grow',
      ...(from === 'sessions' ? { sessions: value } : { documents: value }),
      now: value,
    })
    choose(undefined)
  }
  return { on, set, busy: chosen !== undefined || (working && !on) }
}
