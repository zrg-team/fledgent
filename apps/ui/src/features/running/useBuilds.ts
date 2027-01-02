import { useCallback } from 'react'
import { running } from '../../services/api'
import { useKept } from '../../lib/kept/kept'
import { useEvery } from '../../lib/useEvery'
import { hasBuilds } from './builds'

const near = 5000
const far = 30000

/**
 * The CI runs of a project. The app decides when GitHub is asked again, and notices a push at once. So
 * most of these questions stay on this computer. `on` is the switch of the project.
 */
export function useBuilds(id: string, on: boolean) {
  const about = id + on
  const { value: seen, keep } = useKept('builds', id, String(on))
  const look = useCallback(
    async (current: () => boolean) => {
      const seen = await running.builds(id)
      if (current()) keep(seen)
    },
    [id, about],
  )
  useEvery(!seen || (on && hasBuilds(seen)) ? near : far, about, look)
  return seen
}
