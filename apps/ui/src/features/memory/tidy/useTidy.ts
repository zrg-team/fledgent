import type { MemoryTidy } from '@fledgent/contracts'
import { useEffect } from 'react'
import { memory } from '../../../services/api'
import { again, reread, useAnswer, useTurn } from '../store'

/** While somebody compares, every step of it is shown. */
const soon = 1200

/** What can be better in one place, or in all of them without one. `pace` is how soon it asks again. */
export const useTidy = (place?: string, waiting = false, pace = again) =>
  useAnswer<MemoryTidy>(
    `tidy ${place ?? ''}`,
    (rev) => memory.tidy(place, rev),
    (value) => (waiting || value?.run ? soon : pace),
  )

/** A message leads to the suggestions. The page that it leads to may not be there yet. */
let wanted = false
export function wantTidy() {
  wanted = true
  reread()
}
export function useWanted(open: () => void) {
  const turn = useTurn()
  useEffect(() => {
    if (!wanted) return
    wanted = false
    open()
  }, [turn])
}
