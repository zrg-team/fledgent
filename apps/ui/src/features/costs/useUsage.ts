import type { Usage } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { usage } from '../../services/api'

/** The stored figures, read again whenever an update has finished, also one the app started. */
export function useUsage({ working, doing, reading }: AppCtx) {
  const [data, show] = useState<Usage>(),
    [problem, fail] = useState<Text>('')
  const load = useCallback(async () => {
    try {
      show(await usage())
      fail('')
    } catch (e) {
      fail(toText(e))
    }
  }, [])
  const updating = reading === 'costScan' || doing === 'costScan'
  useEffect(() => {
    if (!working) void load()
  }, [working, updating, load])
  // Before the history was read, what the app is reading now decides whether there is anything.
  const unknown = data ? data.at === null && !!reading : !problem
  return { data, show, problem, load, updating, loading: working || updating || unknown }
}
