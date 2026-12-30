import type { Ctx } from '../../app/context'
import { useChosen } from '../grow/chosen'

/** Whether all clients of a project use one memory, and a way to change that. */
export function useSharing({ a, remember, fail }: Ctx) {
  const [chosen, choose] = useChosen(a.id + ' share')
  async function set(on: boolean) {
    choose(on)
    await remember({ op: 'syncShare', id: a.id, version: a.version, on }).catch(fail)
    choose(undefined)
  }
  return { on: chosen ?? !!a.sync?.share, set, busy: chosen !== undefined }
}
