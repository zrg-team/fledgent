import type { MemoryFull } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useState } from 'react'
import { useEvery } from '../../lib/useEvery'
import { useLocal } from '../../lib/useLocal'
import { memory } from '../../services/api'
import { useTurn } from './store'

const again = 15000
type Found = { id: string; full?: MemoryFull; problem?: Text }

/**
 * One memory or file with all of its text. Until the answer for another one is there, the last one
 * stays, so that nothing flickers from one to the next.
 */
export function useFull(id: string | undefined): Found | undefined {
  const turn = useTurn()
  const [found, set] = useState<Found>()
  useEvery(id === undefined ? 0 : again, `${id} ${turn}`, async (current) => {
    if (id === undefined) return
    let next: Found
    try {
      next = { id, full: await memory.read(id) }
    } catch (e) {
      next = { id, problem: toText(e) }
    }
    if (current()) set((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
  })
  const local = useLocal(found)
  return id === undefined ? undefined : local
}
