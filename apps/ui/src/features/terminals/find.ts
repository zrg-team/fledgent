import type { Hit } from '@fledgent/contracts'
import { createContext, useCallback, useContext } from 'react'
import { nameOfSource, type Source } from './source'

/** What the user looks for in a conversation. */
export type Find = {
  /** The conversation it is about, see nameOfSource. */
  of: string
  text: string
  /** A marker can open the saved conversation without opening the search panel. */
  jumpOnly?: true
  /** The row that is shown. The same one can be asked for again, so it is a new object then. */
  hit?: Hit
}
export type Finding = { find?: Find; set: (find?: Find) => void }
/** Only one conversation of the page is searched at a time. */
export const FindContext = createContext<Finding>({ set() {} })

/** The search in one conversation, and how to open, change or close it. */
export function useFind(source: Omit<Source, 'agent'> | undefined) {
  const { find, set } = useContext(FindContext)
  const of = source && nameOfSource(source)
  const current = of && find?.of === of ? find : undefined
  const jump = useCallback(
    (hit: Hit) => {
      if (of) set({ ...(current ?? { of, text: '', jumpOnly: true }), hit: { ...hit } })
    },
    [of, current, set],
  )
  return {
    /** Without an ID its client has not told what to search yet. */
    able: !!of,
    find: current,
    searching: !!current && !current.jumpOnly,
    jump,
    open: () => of && set({ of, text: find?.text ?? '' }),
    change: (next: Partial<Omit<Find, 'of'>>) => of && set({ of, text: '', ...current, ...next }),
    close: () => set(undefined),
  }
}
export type FindIn = ReturnType<typeof useFind>
