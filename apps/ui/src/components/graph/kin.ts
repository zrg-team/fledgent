import type { Wire } from './physics'

/** After so many rounds, friends are next to each other. */
const rounds = 40

/**
 * How closely dots are linked, as one number for each: from 0 to 1, or -1 for one without a line. The
 * nearer the numbers of two dots, the closer they are linked, also by way of others. So a color made
 * of it changes from one circle of friends to the next, and hardly within one.
 *
 * Only lines within a group count, and each group has all numbers for itself.
 */
export function kin(
  count: number,
  wires: readonly Wire[],
  group: (i: number) => string | number,
): Float32Array {
  const near = Array.from({ length: count }, (): number[] => [])
  for (const [a, b] of wires) {
    if (a === b || group(a) !== group(b)) continue
    near[a]!.push(b)
    near[b]!.push(a)
  }
  const seen = new Uint8Array(count),
    circles = new Map<string | number, number[][]>()
  for (let i = 0; i < count; i++) {
    if (seen[i] || !near[i]!.length) continue
    const circle = steps(i, near).order
    for (const n of circle) seen[n] = 1
    const own = circles.get(group(i)) ?? []
    circles.set(group(i), [...own, circle])
  }
  const all = new Float32Array(count).fill(-1)
  for (const own of circles.values()) {
    // Those of the largest circle get the largest part of the numbers.
    const line = own.sort((a, b) => b.length - a.length).flatMap((circle) => lineUp(circle, near))
    line.forEach((i, n) => (all[i] = (n + 0.5) / line.length))
  }
  return all
}

/** All that can be reached from one dot, the nearest first, and how many lines it takes. */
export function steps(from: number, near: readonly Iterable<number>[], most = Infinity) {
  const far = new Map([[from, 0]]),
    order = [from]
  for (const i of order) {
    const next = far.get(i)! + 1
    if (next > most) break
    for (const j of near[i]!) {
      if (far.has(j)) continue
      far.set(j, next)
      order.push(j)
    }
  }
  return { far, order }
}

/**
 * Puts a circle into a line. It starts with how far everybody is from one end. Then everybody moves
 * towards the middle of their friends, again and again.
 */
function lineUp(circle: readonly number[], near: readonly number[][]): number[] {
  const { order } = steps(circle[0]!, near),
    { far } = steps(order.at(-1)!, near)
  let at = new Map<number, number>(far)
  const lines = circle.reduce((sum, i) => sum + near[i]!.length, 0)
  for (let n = 0; n < rounds; n++) {
    const next = new Map<number, number>()
    let middle = 0
    for (const i of circle) {
      const own = near[i]!
      const there = (at.get(i)! + own.reduce((sum, j) => sum + at.get(j)!, 0) / own.length) / 2
      next.set(i, there)
      middle += (there * own.length) / lines
    }
    // Without this, all of them would meet in one place.
    for (const [i, there] of next) next.set(i, there - middle)
    at = next
  }
  return [...circle].sort((a, b) => at.get(a)! - at.get(b)! || a - b)
}
