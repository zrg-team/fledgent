import { toText, type Text } from '@fledgent/i18n'
import { useCallback, useEffect, useState } from 'react'
import type { AppCtx } from '../../app/context'
import { useKept } from '../../lib/kept/kept'
import { storage } from '../../services/api'

/** The figures of the disk, read again whenever a change has finished. */
export function useStorage({ working }: AppCtx, machine: boolean) {
  const { value: totals, keep: keepTotals } = useKept('totals', ''),
    { value: parts, keep: keepParts, old } = useKept('parts', machine ? '' : undefined),
    [problem, fail] = useState<Text>(''),
    [reading, setReading] = useState(false)
  const load = useCallback(async () => {
    setReading(true)
    try {
      // The parts take longer, because every file counts. The page does not wait for them.
      const slow = machine ? storage.parts().then(keepParts) : undefined
      keepTotals(await storage.totals())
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
  return { totals, parts, old, problem, load, reading }
}
export type Figures = ReturnType<typeof useStorage>
