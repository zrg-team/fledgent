import type { Nearby } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useKept } from '../../lib/kept/kept'
import { nearby } from '../../services/api'

/**
 * Documents of the project that it does not learn from yet. Nothing is known until the answer is
 * there. Without one, the page only leaves them out.
 */
export function useNearby({ a }: Ctx): Nearby[] | undefined {
  const { value: known, keep } = useKept('nearby', a.id),
    [failed, fail] = useState('')
  const sources = a.documents?.sources.map((s) => s.path) ?? []
  useEffect(() => {
    let left = false
    nearby(a.id).then(
      (list) => !left && keep(list),
      () => !left && fail(a.id),
    )
    return () => {
      left = true
    }
  }, [a.id, sources.join('\n')])
  // One that was added a moment ago is gone at once.
  const list = known ?? (failed === a.id ? [] : undefined)
  return list?.filter((n) => !sources.includes(n.path))
}
