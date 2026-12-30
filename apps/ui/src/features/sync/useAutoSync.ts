import type { SyncRule } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useChosen } from '../grow/chosen'

/** Whether the clients of a project are kept alike by a rule, now and later, and a way to change that. */
export function useAutoSync({ a, send }: Ctx) {
  const [chosen, choose] = useChosen(a.id + ' sync')
  const rule = a.sync?.rule
  async function set(on: boolean, by: SyncRule = rule ?? 'newer') {
    choose(on)
    await send({ op: 'syncAuto', rule: on ? by : undefined })
    choose(undefined)
  }
  return { on: chosen ?? !!rule, rule: rule ?? 'newer', set, busy: chosen !== undefined }
}
