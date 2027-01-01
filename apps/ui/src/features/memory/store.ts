import type { MemoryHits, MemoryHome, MemoryPage } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useEvery } from '../../lib/useEvery'
import { useLocal } from '../../lib/useLocal'
import { memory } from '../../services/api'
import { together } from './model'

/** An agent can write something at any time. As long as nothing has changed, the answer is empty. */
export const again = 15000
/** While somebody types, the search waits this long for the next letter. */
const typing = 110
/** So many of them are shown, the best first. */
const all = 200

/** The last answers. A page that was open before is there at once, and then brought up to date. */
const known = new Map<string, { rev: string }>()
const problems = new Map<string, Text>()
let turn = 0
const listeners = new Set<() => void>()
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
const tellAll = () => {
  for (const tell of listeners) tell()
}
/** Something was changed, so everything that is on the screen is read again at once. */
export function reread() {
  turn++
  tellAll()
}
export const useTurn = () => useSyncExternalStore(listen, () => turn)

/** What other pages lead to: one memory or those of a member, a text to write down, or what happens by
 * itself. */
type Asked = { open: string } | { member: string } | { write: string } | { show: 'switches' }
let asked: Asked | undefined
/** The page for memories takes it up, at once or as soon as it is there. */
export function askFor(what?: Asked) {
  asked = what
  tellAll()
}
export const useAsked = () => useSyncExternalStore(listen, () => asked)

export function useAnswer<T extends { rev: string }>(
  key: string | undefined,
  ask: (rev?: string) => Promise<T | null>,
  /** How soon it is asked again, for an answer that changes faster than others. */
  pace: (value?: T) => number = () => again,
) {
  const now = useTurn()
  const get = () => (key === undefined ? undefined : known.get(key))
  const value = useSyncExternalStore(listen, get) as T | undefined
  const problem = useSyncExternalStore(listen, () => (key === undefined ? undefined : problems.get(key)))
  useEvery(key === undefined ? 0 : pace(value), `${key} ${now}`, async (current) => {
    if (key === undefined) return
    try {
      const next = await ask(known.get(key)?.rev)
      if (!current()) return
      if (!next && !problems.has(key)) return
      if (next) known.set(key, next)
      problems.delete(key)
    } catch (e) {
      if (!current()) return
      problems.set(key, toText(e))
    }
    tellAll()
  })
  return { value: useLocal(value), problem: value ? undefined : problem }
}

/** Every place where something is remembered. Nothing is asked while nobody `needs` it. */
export const useHome = (needs = true) => useAnswer<MemoryHome>(needs ? '' : undefined, memory.home)
/** Everything in one place, or in all of them `together`. Without an ID nothing is asked. */
export const usePlace = (id: string | undefined, pace = again) =>
  useAnswer<MemoryPage>(
    id,
    (rev) => memory.place(id === together ? undefined : id, rev),
    () => pace,
  )

/** Matches for any word, ranked by relevance. The last word can still be incomplete. */
export function useFound(text: string, place?: string, count = all): MemoryHits | undefined {
  const wanted = text.trim(),
    now = useTurn()
  const [found, set] = useState<MemoryHits>()
  useEffect(() => {
    if (!wanted) return set(undefined)
    let stopped = false
    const timer = window.setTimeout(() => {
      memory
        .find({ text: wanted, count, place })
        .then((hits) => stopped || set(hits))
        // The next letter asks again.
        .catch(() => {})
    }, typing)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [wanted, place, count, now])
  const local = useLocal(found)
  return wanted ? local : undefined
}
