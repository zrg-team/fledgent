import { useState } from 'react'
import type { Ctx } from '../../app/context'

/** Whether all clients of a project use one memory, and a way to change that. */
export function useSharing({ a, remember, fail }: Ctx) {
  const [chosen, choose] = useState<boolean>()
  async function set(on: boolean) {
    choose(on)
    await remember({ op: 'syncShare', id: a.id, version: a.version, on }).catch(fail)
    choose(undefined)
  }
  return { on: chosen ?? !!a.sync?.share, set, busy: chosen !== undefined }
}
