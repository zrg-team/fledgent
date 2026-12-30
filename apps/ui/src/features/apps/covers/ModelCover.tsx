import type { CoverProps } from './types'
import { useScene, type Draw } from './useScene'

type Point = [number, number, number]
type Face = { detail?: boolean; points: Point[]; hue: number; full: number; light: number }
type Solid = { at: Point; faces: Face[] }

const ring = (n: number, r: number, y: number, x = 0, z = 0, uneven = 0): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2,
      own = r * (1 + uneven * Math.sin(i * 2.7 + 1))
    return [x + Math.cos(a) * own, y, z + Math.sin(a) * own]
  })
/** The sides between two rings of the same number of points. */
const sides = (low: Point[], high: Point[], look: Omit<Face, 'points'>): Face[] =>
  low.map((p, i) => {
    const next = (i + 1) % low.length
    return { ...look, points: [p, high[i]!, high[next]!, low[next]!] }
  })
const cone = (low: Point[], tip: Point, look: Omit<Face, 'points'>): Face[] =>
  low.map((p, i) => ({ ...look, points: [p, tip, low[(i + 1) % low.length]!] }))

const rock = { hue: 24, full: 26, light: 44 },
  meadow = { hue: 96, full: 46, light: 56 },
  trunk = { hue: 22, full: 38, light: 36 }
function tree(x: number, z: number, size: number, hue: number): Solid {
  const y = 0.02,
    leaves = { hue, full: 44, light: 46 }
  return {
    at: [x, 0, z],
    faces: [
      ...sides(ring(5, 0.055 * size, y, x, z), ring(5, 0.045 * size, y + 0.2 * size, x, z), trunk),
      ...[0, 1, 2].flatMap((i) =>
        cone(
          ring(7, (0.27 - i * 0.062) * size, y + (0.17 + i * 0.17) * size, x, z),
          [x, y + (0.55 + i * 0.17) * size, z],
          { ...leaves, light: leaves.light + i * 5 },
        ),
      ),
    ],
  }
}
function hut(x: number, z: number): Solid {
  const [w, d, h, top] = [0.25, 0.19, 0.29, 0.5],
    wall = { hue: 38, full: 60, light: 78 },
    roof = { hue: 8, full: 62, light: 54 }
  const at = (a: number, y: number, b: number): Point => [x + a * w, y, z + b * d]
  const low = [at(-1, 0, -1), at(1, 0, -1), at(1, 0, 1), at(-1, 0, 1)],
    high = low.map(([a, , b]): Point => [a, h, b])
  const ridge = [at(-1.15, top, 0), at(1.15, top, 0)] as const,
    eave = (a: number, b: number) => at(a * 1.15, h - 0.03, b * 1.35)
  return {
    at: [x, 0, z],
    faces: [
      ...sides(low, high, wall),
      ...[-1, 1].map((side) => {
        const pane = (a: number, y: number) => at(side * 1.01, y, a * side)
        return {
          detail: true,
          hue: 42,
          full: 95,
          light: 64,
          points: [pane(-0.38, 0.09), pane(-0.38, 0.23), pane(0.38, 0.23), pane(0.38, 0.09)],
        }
      }),
      { ...wall, points: [at(-1, h, 1), at(-1, top - 0.02, 0), at(-1, h, -1)] },
      { ...wall, points: [at(1, h, -1), at(1, top - 0.02, 0), at(1, h, 1)] },
      { ...roof, points: [eave(1, 1), ridge[1], ridge[0], eave(-1, 1)] },
      { ...roof, points: [eave(-1, -1), ridge[0], ridge[1], eave(1, -1)] },
      {
        detail: true,
        hue: 18,
        full: 48,
        light: 34,
        points: [at(0.25, 0, 1.01), at(0.25, 0.18, 1.01), at(-0.25, 0.18, 1.01), at(-0.25, 0, 1.01)],
      },
    ],
  }
}
const rim = ring(13, 0.98, 0, 0, 0, 0.05),
  waist = ring(13, 0.72, -0.34, 0, 0, 0.13)
const island: Face[] = [
  { ...meadow, points: [...rim].reverse() },
  ...sides(ring(13, 1, -0.1, 0, 0, 0.05), rim, { ...meadow, light: 45 }),
  ...sides(waist, ring(13, 1, -0.1, 0, 0, 0.05), rock),
  ...cone(waist, [0.06, -0.78, 0], rock).map((f) => ({ ...f, points: [...f.points].reverse() })),
]
const solids = [
  tree(-0.5, 0.2, 0.92, 150),
  tree(-0.22, -0.52, 1.12, 140),
  tree(0.55, -0.4, 0.85, 158),
  hut(0.05, 0.38),
]
const tilt = 0.42,
  sun: Point = [-0.5, 0.75, 0.44]

/** A small island turns. A line moves over it: the wire model on one side, the finished one on the other. */
const draw: Draw = (ctx, w, h, time) => {
  const size = Math.min(w / 2.7, h / 2.22),
    turn = -1.26 + time * 0.00035,
    split = w * (0.5 - 0.4 * Math.cos((time / 7000) * Math.PI * 2))
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
  const spin = ([x, y, z]: Point): Point => [x * cos - z * sin, y, x * sin + z * cos]
  const flat = ([x, y, z]: Point) =>
    [w / 2 + x * size, h * 0.59 - (y * Math.cos(tilt) - z * Math.sin(tilt)) * size] as const
  const far = ([, y, z]: Point) => z * Math.cos(tilt) + y * Math.sin(tilt)

  const ordered = [
    island,
    ...[...solids].sort((a, b) => far(spin(a.at)) - far(spin(b.at))).map((s) => s.faces),
  ].map((faces) =>
    faces
      .map((f) => {
        const own = f.points.map(spin)
        return { ...f, own, depth: own.reduce((sum, p) => sum + far(p), 0) / own.length }
      })
      // The windows and door sit on their walls, even when their centres are farther away.
      .sort((a, b) => Number(!!a.detail) - Number(!!b.detail) || a.depth - b.depth),
  )
  const outline = (points: Point[]) => {
    ctx.beginPath()
    for (const p of points) ctx.lineTo(...flat(p))
    ctx.closePath()
  }
  const side = (left: boolean, work: () => void) => {
    ctx.save()
    ctx.beginPath()
    if (left) ctx.rect(0, 0, split, h)
    else ctx.rect(split, 0, w - split, h)
    ctx.clip()
    work()
    ctx.restore()
  }
  side(false, () => {
    for (const { own, hue, full, light } of ordered.flat()) {
      const [a, b, c] = own as [Point, Point, Point]
      const u = b.map((v, i) => v - a[i]!) as Point,
        v = c.map((v, i) => v - a[i]!) as Point
      const n: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const long = Math.hypot(...n) || 1
      if (far(n) <= 0) continue
      const lit = (n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]) / long
      ctx.fillStyle =
        ctx.strokeStyle = `hsl(${hue} ${full}% ${light * (0.62 + 0.46 * Math.max(0, lit))}%)`
      // A thin line in the same colour closes the gaps between two faces.
      ctx.lineWidth = Math.max(0.6, w / 900)
      outline(own)
      ctx.fill()
      ctx.stroke()
    }
  })
  side(true, () => {
    ctx.fillStyle = '#10192a66'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#a4bbf51c'
    ctx.lineWidth = Math.max(0.6, w / 640)
    ctx.beginPath()
    for (let i = 0; i < 20; i++) {
      ctx.moveTo((w * i) / 20, 0)
      ctx.lineTo((w * i) / 20, h)
      ctx.moveTo(0, (w * i) / 20)
      ctx.lineTo(w, (w * i) / 20)
    }
    ctx.stroke()
    ctx.strokeStyle = '#ffb35c'
    ctx.lineWidth = Math.max(0.6, w / 720)
    ctx.globalAlpha = 0.76
    for (const { own } of ordered.flat()) {
      outline(own)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = '#ffd9a8'
    const dot = Math.max(1.4, w / 260)
    for (const p of rim.concat(waist)) {
      const [x, y] = flat(spin(p))
      ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot)
    }
  })
  ctx.fillStyle = '#ffffffb0'
  ctx.fillRect(split - w / 640, 0, w / 320, h)
}

export function ModelCover({ playing }: CoverProps) {
  const { canvas } = useScene(draw, playing, 1390)
  return <canvas ref={canvas} className="coverCanvas" />
}
