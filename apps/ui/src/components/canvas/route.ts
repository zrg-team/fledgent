import type { Box, Point } from './camera'

/** The end of a wire: the side of a node where it starts, and the point it is drawn to first. */
type End = Point & { bend: Point }
type Side = 'left' | 'right' | 'top' | 'bottom'
/** The straight part of a steep wire, from one height to the other. */
type Trunk = { x: number; from: number; to: number }
/** The curve of a wire. */
export type Curve = { from: End; to: End; trunk?: Trunk }

/** The small circle at the end of a wire touches the node and is not covered by it. */
const stand = 3
/** Less room than this between two nodes, and a wire may start at any side. */
const narrow = 6
/** A wire that goes up or down for longer than this, and this many times as far as to the side, is steep. */
const steep = { long: 240, times: 4 }
/** How much of its height a steep wire needs for a bend. */
const bow = 40
/** Between the trunks of two nodes. */
const lane = 6

function start({ left, top, right, bottom }: Box, side: Side): Point {
  if (side === 'left' || side === 'right')
    return { x: side === 'left' ? left - stand : right + stand, y: (top + bottom) / 2 }
  return { x: (left + right) / 2, y: side === 'top' ? top - stand : bottom + stand }
}

/** The end of a wire with its bend. It is longer when the other end is behind the node, or on the same side. */
function end(at: Point, other: Point, side: Side, same: boolean): End {
  const out = side === 'left' || side === 'top' ? -1 : 1,
    flat = side === 'left' || side === 'right'
  const ahead = (flat ? other.x - at.x : other.y - at.y) * out
  const reach = same ? Math.max(0, ahead) + 38 : ahead > 0 ? ahead * 0.46 : 38 - ahead * 0.2
  return {
    ...at,
    bend: flat ? { x: at.x + reach * out, y: at.y } : { x: at.x, y: at.y + reach * out },
  }
}

const normals: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
}
/** How good a pair of sides is: a short way that does not turn back below one of its nodes. */
function cost(a: Box, b: Box, from: Side, to: Side) {
  const p = start(a, from),
    q = start(b, to),
    n = normals[from],
    m = normals[to]
  const x = q.x - p.x + (m.x - n.x) * 8,
    y = q.y - p.y + (m.y - n.y) * 8
  const back = Math.max(0, -(x * n.x + y * n.y)) + Math.max(0, x * m.x + y * m.y)
  return Math.hypot(x, y) + 2 * back
}
const beside: Side[] = ['right', 'left'],
  around: Side[] = [...beside, 'bottom', 'top']

/**
 * Thirty curves from one node to thirty sessions below it lie so close together that they become one
 * thick beam. So the steep ones share a line, and each of them leaves it where its session is. `nth` is
 * the place of the node among those above and below it. Each has a line of its own.
 */
function trunkOf(p: Point, q: Point, nth: number): Trunk | undefined {
  const wide = q.x - p.x,
    high = q.y - p.y
  if (Math.abs(high) < Math.max(steep.long, steep.times * Math.abs(wide))) return
  const room = Math.max(1, Math.floor((Math.abs(wide) / 2 - 12) / lane) * 2 + 1),
    at = Math.max(0, nth) % room
  // In the middle, then right and left of it.
  const aside = (at % 2 ? 1 : -1) * Math.ceil(at / 2) * lane,
    down = Math.sign(high) * bow
  return { x: p.x + wide / 2 + aside, from: p.y + down, to: q.y - down }
}

/**
 * The way from one node to another, wherever somebody has put them. A row in a card has other rows
 * above and below it, so its wires leave at the left or right.
 */
export function route(a: Box, b: Box, aIsRow: boolean, bIsRow: boolean, nth = 0): Curve {
  let from: Side = 'right',
    to: Side = 'left'
  // Most maps go from left to right, and stay like that as long as there is room between the nodes.
  if (a.left - b.right >= narrow) [from, to] = ['left', 'right']
  else if (b.left - a.right < narrow) {
    let least = Infinity
    for (const one of aIsRow ? beside : around)
      for (const other of bIsRow ? beside : around) {
        const now = cost(a, b, one, other)
        if (now < least) [least, from, to] = [now, one, other]
      }
  }
  const p = start(a, from),
    q = start(b, to),
    across = (from === 'right' && to === 'left') || (from === 'left' && to === 'right')
  return {
    ...{ from: end(p, q, from, from === to), to: end(q, p, to, from === to) },
    trunk: across ? trunkOf(p, q, nth) : undefined,
  }
}

const round = (n: number) => Math.round(n * 10) / 10
const pair = ({ x, y }: Point) => round(x) + ' ' + round(y)

/** The bend from the end of a steep wire to its trunk: the four points of a curve. */
const bendOf = (at: Point, x: number, y: number): Point[] => [
  { x: at.x, y: at.y },
  { x: at.x + (x - at.x) * 0.7, y: at.y },
  { x, y: at.y + (y - at.y) * 0.3 },
  { x, y },
]
/** The curves of a wire. Between two of them it is straight. */
function curvesOf({ from, to, trunk }: Curve): Point[][] {
  if (!trunk) return [[from, from.bend, to.bend, to]]
  return [bendOf(from, trunk.x, trunk.from), bendOf(to, trunk.x, trunk.to).reverse()]
}

export const pathOf = (curve: Curve) =>
  curvesOf(curve)
    .map(([a, b, c, d], i) => `${i ? 'L' : 'M'}${pair(a!)} C${pair(b!)} ${pair(c!)} ${pair(d!)}`)
    .join(' ')

/** Points along the curve, for what moves on it. */
export function pointsOf(curve: Curve, count = 24): Point[] {
  const all = curvesOf(curve),
    each = count / all.length
  return all.flatMap(([p, q, r, s]) =>
    Array.from({ length: each + 1 }, (_, i) => {
      const b = i / each,
        a = 1 - b
      const mix = (k: 'x' | 'y') =>
        a * a * a * p![k] + 3 * a * a * b * q![k] + 3 * a * b * b * r![k] + b * b * b * s![k]
      return { x: mix('x'), y: mix('y') }
    }),
  )
}

/**
 * The way of something that has a front: each point with the turn it has there, in radians, and the part
 * of the time that has gone by then. And how long all of it is.
 */
export function courseOf(curve: Curve, back = false) {
  const path = pointsOf(curve)
  if (back) path.reverse()
  let turn = 0,
    long = 0
  const stops = path.map((at, i) => {
    const from = path[Math.max(0, i - 1)]!,
      to = path[Math.max(1, i)]!
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    // The same direction has many numbers. With the nearest one it never spins between two points.
    turn = i ? angle + 2 * Math.PI * Math.round((turn - angle) / (2 * Math.PI)) : angle
    if (i) long += Math.hypot(to.x - from.x, to.y - from.y)
    return { ...at, turn, gone: long }
  })
  // On a curve the points are nearer to each other at both ends, so that it starts and stops gently. A
  // trunk has none in the middle, so there the distance counts.
  const part = (gone: number, i: number) => (curve.trunk ? gone / long : i / (stops.length - 1))
  return { stops: stops.map(({ gone, ...stop }, i) => ({ ...stop, offset: part(gone, i) })), long }
}
