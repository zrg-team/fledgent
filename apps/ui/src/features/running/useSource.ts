import type { LiveSource } from '@fledgent/contracts'
import { startTransition, useCallback, useRef, useState } from 'react'
import { share } from '../../lib/share'
import { useEvery } from '../../lib/useEvery'
import { running } from '../../services/api'
import type { Kept } from './model'

const near = 4000
const far = 30000

/**
 * What is changed and committed in the folders of a project. The app decides which of them it looks at
 * again. The worktrees in which a session runs come first.
 */
export function useSource(id: string, sessions: Kept[] | undefined) {
  const [state, set] = useState<{ id: string; seen?: LiveSource }>({ id })
  const seen = state.id === id ? state.seen : undefined
  const own = useRef<Parameters<typeof running.source>[1]>([])
  own.current = (sessions ?? [])
    .flatMap(({ client, key, tree, ended }) =>
      key && !ended ? [{ client, key, tree: tree ?? undefined }] : [],
    )
    .slice(0, 100)
  const look = useCallback(
    async (current: () => boolean) => {
      const seen = await running.source(id, own.current)
      if (current()) startTransition(() => set((old) => share(old, { id, seen })))
    },
    [id],
  )
  useEvery(!seen || seen.places.length ? near : far, id, look)
  return seen
}
