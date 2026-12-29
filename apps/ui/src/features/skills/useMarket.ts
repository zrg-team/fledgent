import type { Market, MarketNote, MarketPick, MarketView, Topic } from '@fledgent/contracts'
import { toText, type Text } from '@fledgent/i18n'
import { useEffect, useRef, useState } from 'react'
import { useLocal } from '../../lib/useLocal'
import { market, marketNotes } from '../../services/api'

const page = 24
/** Small groups side by side, so that one slow download holds up only a few cards. */
const batch = 3
const workers = 4
export const keyOfPick = (x: MarketPick) => x.registry + ':' + x.id
export type Notes = Record<string, MarketNote | null | undefined>
type Search = { view: MarketView; topic?: Topic; query: string }

/** One list of the market. What a card needs from the skill itself arrives later. */
export function useMarket(agent: string, { view, topic, query }: Search) {
  const [data, show] = useState<Market>(),
    [problem, fail] = useState<Text>(''),
    [loading, wait] = useState(true),
    [filling, fill] = useState(false),
    [notes, note] = useState<Notes>({}),
    [count, grow] = useState(page)
  const run = useRef(0),
    asked = useRef(new Set<string>())

  async function load(size: number, fresh = false) {
    const mine = ++run.current
    wait(true)
    fill(false)
    fail('')
    const question = {
      op: 'market' as const,
      agent,
      view,
      count: size,
      ...(topic && { topic }),
      ...(query && { query }),
    }
    try {
      let found = await market({ ...question, ...(fresh ? { fresh } : { first: true }) })
      if (mine !== run.current) return
      show(found)
      wait(false)
      void describe(found, mine)
      if (!found.partial) return
      fill(true)
      found = await market(question)
      if (mine !== run.current) return
      show(found)
      fill(false)
      await describe(found, mine)
    } catch (e) {
      if (mine !== run.current) return
      fail(toText(e))
      wait(false)
      fill(false)
    }
  }
  /** Downloads and checks the skills on screen, once for each. */
  async function describe({ items }: Market, mine: number) {
    const open = items.filter((x) => !x.note)
    async function work() {
      while (open.length && mine === run.current) {
        const picks = open
          .splice(0, batch)
          .filter((x) => !asked.current.has(keyOfPick(x)))
          .map(({ registry, id }) => ({ registry, id }))
        if (!picks.length) continue
        for (const p of picks) asked.current.add(keyOfPick(p))
        // A card without a note says so. The rest of the list does not depend on it.
        const got = await marketNotes(picks).catch(() => [])
        const found = new Map(got.map((n) => [keyOfPick(n), n]))
        note((old) => ({
          ...old,
          ...Object.fromEntries(picks.map((p) => [keyOfPick(p), found.get(keyOfPick(p)) ?? null])),
        }))
      }
    }
    await Promise.all(Array.from({ length: workers }, work))
  }
  useEffect(() => {
    grow(page)
    void load(page)
    return () => void run.current++
  }, [agent, view, topic, query])

  return {
    data: useLocal(data),
    problem,
    loading,
    filling,
    notes: useLocal(notes),
    again: () => load(count, true),
    more() {
      grow(count + page)
      void load(count + page)
    },
  }
}
