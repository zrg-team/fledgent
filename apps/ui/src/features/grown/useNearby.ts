import type { Nearby } from '@fledgent/contracts'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { nearby } from '../../services/api'

/**
 * Documents of the project that it does not learn from yet. Nothing is known until the answer is
 * there. Without one, the page only leaves them out.
 */
export function useNearby({ a }: Ctx): Nearby[] | undefined {
  const [found, show] = useState<{ id: string; list: Nearby[] }>()
  const sources = a.documents?.sources.map((s) => s.path) ?? []
  useEffect(() => {
    let left = false
    const keep = (list: Nearby[]) => {
      if (!left) show({ id: a.id, list })
    }
    nearby(a.id).then(keep, () => keep([]))
    return () => {
      left = true
    }
  }, [a.id, sources.join('\n')])
  // One that was added a moment ago is gone at once.
  return found?.id === a.id ? found.list.filter((n) => !sources.includes(n.path)) : undefined
}
