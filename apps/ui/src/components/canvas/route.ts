import type { Box, Point } from './camera'

/** The end of a wire: the side of a node where it starts, and the point it is drawn to first. */
type End = Point & { bend: Point }
type Side = 'left' | 'right' | 'top' | 'bottom'
/** The curve of a wire. */
export type Curve = { from: End; to: End }

/** The small circle at the end of a wire touches the node and is not covered by it. */
const stand = 3
/** Less room than this between two nodes, and a wire may start at any side. */
const narrow = 6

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
 * The way from one node to another, wherever somebody has put them. A row in a card has other rows
 * above and below it, so its wires leave at the left or right.
 */
export function route(a: Box, b: Box, aIsRow: boolean, bIsRow: boolean): Curve {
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
    q = start(b, to)
  return { from: end(p, q, from, from === to), to: end(q, p, to, from === to) }
}

const round = (n: number) => Math.round(n * 10) / 10
const pair = ({ x, y }: Point) => round(x) + ' ' + round(y)

export function pathOf({ from, to }: Curve) {
  return `M${pair(from)} C${pair(from.bend)} ${pair(to.bend)} ${pair(to)}`
}

/** Points along the curve, for what moves on it. */
export function pointsOf({ from, to }: Curve, count = 24): Point[] {
  return Array.from({ length: count + 1 }, (_, i) => {
    const b = i / count,
      a = 1 - b
    const mix = (p: number, q: number, r: number, s: number) =>
      a * a * a * p + 3 * a * a * b * q + 3 * a * b * b * r + b * b * b * s
    return {
      x: mix(from.x, from.bend.x, to.bend.x, to.x),
      y: mix(from.y, from.bend.y, to.bend.y, to.y),
    }
  })
}

/**
 * The way of something that has a front: each point with the turn it has there, in radians, and how
 * long all of it is.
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
    return { ...at, turn }
  })
  return { stops, long }
}
