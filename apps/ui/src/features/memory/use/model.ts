import type { MemoryUse, MemoryUses } from '@fledgent/contracts'
import type { Story } from '../../../components/graph/replay'

/** How the memories of a page are used, ready to be looked up. */
export type Used = MemoryUses & { of: ReadonlyMap<string, MemoryUse> }
export const ready = (uses: MemoryUses): Used => ({
  ...uses,
  of: new Map(uses.list.map((u) => [u.id, u])),
})

/** How often a memory is used, as the list tells them apart. */
export const parts = ['often', 'sometimes', 'never'] as const
/** From here on a memory is used often. 1 is the one that is used most. */
const often = 0.6
export function partOf(use: MemoryUse | undefined): (typeof parts)[number] {
  if (!use?.reads) return 'never'
  return use.weight >= often ? 'often' : 'sometimes'
}

/** With less than this, nobody would see on the map that a memory counts more or less than before. */
const visible = 0.1
/** Whether a map of one looks almost like a map of the other. */
export function looksAlike(a: Used, b: Used) {
  const weightIn = (used: Used, id: string) => used.of.get(id)?.weight ?? 0
  return [...new Set([...a.of.keys(), ...b.of.keys()])].every(
    (id) => Math.abs(weightIn(a, id) - weightIn(b, id)) < visible,
  )
}

export type Mate = { id: string; name: string | null; much: number; sessions: number }
/** The memories that are used together with this one, the closest first. */
export function matesOf(used: Used, id: string): Mate[] {
  const own = used.list.findIndex((u) => u.id === id)
  return used.ties
    .flatMap(([a, b, much, sessions]) => {
      const other = used.list[a === own ? b : b === own ? a : -1]
      return other ? [{ id: other.id, name: other.name, much, sessions }] : []
    })
    .sort((a, b) => b.much - a.much)
}

const hour = 3_600_000,
  day = 24 * hour
/** How much time a bar stands for, the first one with which there are not too many of them. */
const sizes = [3 * hour, 6 * hour, day, 7 * day]
const mostBars = 64,
  /** So many bars are still fine when each of them is a day. */
  mostDays = 92
/** One bar of a history: when it begins, and how often something was opened in it. */
export type Bar = { from: number; count: number }
/** The time since the first use in equal parts, up to now: some hours, days or weeks. */
export type Calendar = {
  bars: readonly Bar[]
  each: 'hours' | 'day' | 'week'
  at: (time: number) => number
}

/** Midnight, where the user is. */
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
/** Puts a history into bars. `only` counts the uses of one memory. */
export function calendar({ moments, since, list }: MemoryUses, only?: string): Calendar {
  const now = Date.now(),
    first = midnight(since ?? now)
  const size = sizes.find((s) => (now - first) / s < (s === day ? mostDays : mostBars)) ?? 7 * day,
    days = size / day
  // A day has not always 24 hours, so days are counted by their midnights.
  const place = (time: number) =>
    Math.floor(size < day ? (time - first) / size : Math.round((midnight(time) - first) / day) / days)
  const count = place(now) + 1,
    at = (time: number) => Math.min(count - 1, Math.max(0, place(time)))
  const start = (n: number) =>
    size < day ? first + n * size : new Date(first).setDate(new Date(first).getDate() + n * days)
  const bars = Array.from({ length: count }, (_, n): Bar => ({ from: start(n), count: 0 }))
  const own = only === undefined ? -1 : list.findIndex((u) => u.id === only)
  for (const [time, read] of moments)
    if (only === undefined ? read.length : read.includes(own)) bars[at(time)]!.count++
  return { bars, each: size < day ? 'hours' : size === day ? 'day' : 'week', at }
}

/** All of it takes so many seconds for each bar, within these borders. */
const pace = 0.34,
  shortest = 8,
  longest = 20
/** The history of all memories for the map. Every bar takes equally long, also a day without a session. */
export function storyOf({ moments, list }: MemoryUses, { bars, at }: Calendar): Story {
  const inBar = new Map<number, number>(),
    seen = new Map<number, number>()
  for (const [time] of moments) inBar.set(at(time), (inBar.get(at(time)) ?? 0) + 1)
  const ids = (all: readonly number[]) => all.map((n) => list[n]!.id)
  const events = moments.map(([time, read, wrote]) => {
    const bar = at(time),
      n = seen.get(bar) ?? 0
    seen.set(bar, n + 1)
    return { at: (bar + (n + 0.5) / inBar.get(bar)!) / bars.length, read: ids(read), wrote: ids(wrote) }
  })
  // A memory comes when the session that wrote it did that.
  const born = new Map<string, number>()
  for (const { at, wrote } of events) for (const id of wrote) if (!born.has(id)) born.set(id, at)
  const written = new Set(list.filter((u) => u.born !== null).map((u) => u.id))
  for (const id of born.keys()) if (!written.has(id)) born.delete(id)
  return { events, born, long: Math.min(longest, Math.max(shortest, bars.length * pace)) }
}
