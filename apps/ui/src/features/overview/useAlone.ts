import { useEffect, useMemo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useSteady } from '../../lib/useSteady'
import { useGrow } from '../grow/useGrow'
import { useAutoTidy } from '../memory/tidy/useAutoTidy'
import { useSharing } from '../memory/useSharing'
import { useAutoSync } from '../sync/useAutoSync'

/**
 * What the project does without a question, with a switch for each. What it does by itself asks for
 * nothing any more from the click on, and not only once the first reading has come to its end.
 */
export function useAlone(ctx: Ctx) {
  const { a } = ctx
  const sessions = useGrow(ctx, 'sessions'),
    documents = useGrow(ctx, 'documents'),
    memories = useAutoTidy(ctx),
    share = useSharing(ctx),
    sync = useAutoSync(ctx),
    all = { sessions, documents, memories, share, sync }
  /** Several can be chosen at once. While the first one still learns, the others wait for their turn. */
  const [later, wait] = useState<{ id: Alone; on: boolean }[]>([])
  useEffect(() => {
    const [next, ...rest] = later
    if (!next || ctx.working || Object.values(all).some((x) => x.busy)) return
    wait(rest)
    void all[next.id].set(next.on)
  })
  const is = (id: Alone) => later.find((x) => x.id === id)?.on ?? all[id].on
  const on: Record<Alone, boolean> = {
    ...{ sessions: is('sessions'), documents: is('documents'), memories: is('memories') },
    ...{ share: is('share'), sync: is('sync') },
  }
  const shown = useMemo(
    () => ({
      ...a,
      grow: { ...a.grow, sessions: on.sessions, documents: on.documents },
      trial: a.trial && on.sessions ? { ...a.trial, auto: true } : a.trial,
    }),
    [a, on.sessions, on.documents],
  )
  const own = useSteady({ ...ctx, a: shown })
  return useSteady({
    on,
    /** The project as it is with these choices. */
    ctx: own,
    choose: (id: Alone, value: boolean) =>
      wait((old) => [...old.filter((x) => x.id !== id), { id, on: value }]),
  })
}
export type Alone = 'sessions' | 'documents' | 'memories' | 'share' | 'sync'
export type ByItself = ReturnType<typeof useAlone>
