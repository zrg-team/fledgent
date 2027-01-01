import type { LiveContainers } from '@fledgent/contracts'
import { startTransition, useCallback, useState } from 'react'
import { running } from '../../services/api'
import { share } from '../../lib/share'
import { useEvery } from '../../lib/useEvery'

const near = 3000
const far = 20000

/**
 * The containers of a project. Docker can take its time to answer, so nothing else waits for it. A
 * second question also reads the logs of sessions, and only when there is a container without a name on it.
 */
export function useContainers(id: string, watching: boolean) {
  const [state, set] = useState<{ id: string; seen?: LiveContainers }>({ id })
  const seen = state.id === id ? state.seen : undefined
  const look = useCallback(
    async (current: () => boolean) => {
      const put = (seen: LiveContainers) => startTransition(() => set((old) => share(old, { id, seen })))
      let seen = await running.containers(id)
      if (!current()) return
      put(seen)
      if (seen.unsure === null) return
      seen = await running.containers(id, true)
      if (current()) put(seen)
    },
    [id],
  )
  useEvery(watching && !seen?.problem ? near : far, id, look)
  const refresh = useCallback(() => look(() => true).catch(() => {}), [look])
  return { seen, refresh }
}
