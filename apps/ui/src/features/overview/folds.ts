import { useState } from 'react'
import { useSteady } from '../../lib/useSteady'

/** Which nodes are open: every one with `all`, or none. Those in `turned` are the other way round. */
type State = { all: boolean; turned: ReadonlySet<string> }
const none: ReadonlySet<string> = new Set()
/** As somebody has left the map, for when they come back from another page. */
const left = new Map<string, State>()
/** What a client gets, and one thing inside of a node. They never open together with all nodes. */
const alone = /^(client|in)-/
const openIn = ({ all, turned }: State, id: string) => (all && !alone.test(id)) !== turned.has(id)
const turn = (turned: Set<string>, id: string) => void (turned.delete(id) || turned.add(id))

/**
 * Each node of the map opens and closes on its own, so several can be open side by side. The same
 * holds for the things in it, whose names begin with `in-`.
 */
export function useFolds(project: string, first: string[]) {
  const [state, set] = useState<State>(() => left.get(project) ?? { all: false, turned: new Set(first) })
  left.set(project, state)
  const [opened] = useState(Date.now)
  const change = (how: (turned: Set<string>, old: State) => void) =>
    set((old) => {
      const turned = new Set(old.turned)
      how(turned, old)
      return { ...old, turned }
    })
  return useSteady({
    state,
    /** Since when somebody looks at the map. */
    opened,
    all: state.all,
    isOpen: (id: string) => openIn(state, id),
    /** Every node, or none. It is neither while somebody has opened some of them. */
    mode: [...state.turned].some((id) => !id.startsWith('in-')) ? undefined : state.all,
    toggle: (id: string) => change((turned) => turn(turned, id)),
    /** Opens these, and leaves the others as they are. */
    show: (ids: string[]) =>
      change((turned, { all }) => {
        for (const id of ids) if (!openIn({ all, turned }, id)) turn(turned, id)
      }),
    setAll: (all: boolean) => set({ all, turned: none }),
    /** Opens these and closes all others. */
    only: (ids: string[]) => set({ all: false, turned: new Set(ids) }),
  })
}
export type Folds = ReturnType<typeof useFolds>
