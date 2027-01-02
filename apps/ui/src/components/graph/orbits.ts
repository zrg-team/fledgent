import { kin } from './kin'
import { turn, type Spot, type Wire } from './physics'

/** This far from the middle is the first dot, and so much room has each of the others. */
const inner = 62,
  room = 25.5
/** Between two circles so much of their part of the round stays free. */
const aisle = 0.14

/**
 * Where each dot belongs around the middle: what counts most is nearest to it. Every circle has a side
 * of its own, as wide as it is large, next to the circles that it has most to do with. Dots in no
 * circle fill what is between them.
 */
export function orbits(
  worth: readonly number[],
  circle: readonly (number | undefined)[],
  wires: readonly Wire[],
  holds: readonly number[],
): Spot[] {
  const order = worth.map((_, i) => i).sort((a, b) => worth[b]! - worth[a]! || a - b),
    far = new Float64Array(worth.length),
    angle = Float64Array.from(worth, () => NaN)
  order.forEach((i, n) => (far[i] = Math.hypot(inner, room * Math.sqrt(n))))
  const members = new Map<number, number[]>()
  circle.forEach((c, i) => {
    if (c !== undefined) members.set(c, [...(members.get(c) ?? []), i])
  })
  /** How much two circles have to do with each other. */
  const ties = new Map<string, number>()
  wires.forEach(([a, b], n) => {
    const [from, to] = [circle[a], circle[b]]
    if (from === undefined || to === undefined || from === to) return
    for (const key of [from + ' ' + to, to + ' ' + from]) ties.set(key, (ties.get(key) ?? 0) + holds[n]!)
  })
  const rest = [...members.keys()].sort(
      (a, b) => members.get(b)!.length - members.get(a)!.length || a - b,
    ),
    line = rest.splice(0, 1)
  while (rest.length) {
    const tie = (c: number) => ties.get(line.at(-1) + ' ' + c) ?? 0
    const next = rest.reduce((best, c) => (tie(c) > tie(best) ? c : best))
    line.push(...rest.splice(rest.indexOf(next), 1))
  }
  const all = line.reduce((sum, c) => sum + members.get(c)!.length, 0),
    // Those that are closely tied are also side by side within their circle.
    close = kin(worth.length, wires, (i) => circle[i] ?? 'none ' + i)
  let from = -Math.PI / 2
  for (const c of line) {
    const own = members.get(c)!.sort((a, b) => close[a]! - close[b]! || a - b),
      wide = (2 * Math.PI * own.length) / all
    own.forEach(
      (i, n) => (angle[i] = from + wide * (aisle / 2 + ((n + 0.5) / own.length) * (1 - aisle))),
    )
    from += wide
  }
  order.forEach((i, n) => {
    if (Number.isNaN(angle[i])) angle[i] = n * turn
  })
  return worth.map((_, i) => ({ x: Math.cos(angle[i]!) * far[i]!, y: Math.sin(angle[i]!) * far[i]! }))
}
