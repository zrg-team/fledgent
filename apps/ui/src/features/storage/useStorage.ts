import type { StorageParts, StorageTotals } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { storage } from '../../services/api'

/** The figures of the disk, read again whenever a change has finished. */
export function useStorage({ working }: AppCtx, machine: boolean) {
  const [totals, setTotals] = useState<StorageTotals>(),
    [parts, setParts] = useState<StorageParts>(),
    [problem, fail] = useState<Text>(''),
    [reading, setReading] = useState(false)
  const load = useCallback(async () => {
    setReading(true)
    try {
      // The parts take longer, because every file counts. The page does not wait for them.
      const slow = machine ? storage.parts().then(setParts) : undefined
      setTotals(await storage.totals())
      await slow
      fail('')
    } catch (e) {
      fail(toText(e))
    } finally {
      setReading(false)
    }
  }, [machine])
  useEffect(() => {
    if (!working) void load()
  }, [working, load])
  return { totals, parts, problem, load, reading }
}
export type Figures = ReturnType<typeof useStorage>
