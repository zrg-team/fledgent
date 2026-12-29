import { useState } from 'react'
import type { AppCtx } from '../../app/context'

/** Does something with a session, and then asks how all of them are. Nothing else goes on meanwhile. */
export function useAct({ terminals, fail }: Pick<AppCtx, 'terminals' | 'fail'>) {
  const [busy, setBusy] = useState(false)
  async function act(what: () => Promise<unknown>) {
    setBusy(true)
    try {
      await what()
    } catch (e) {
      fail(e)
    }
    await terminals.refresh()
    setBusy(false)
  }
  return { busy, act }
}
