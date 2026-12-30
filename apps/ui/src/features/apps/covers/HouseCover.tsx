import { blocks, projector, type Block, type View } from './boxes'
import { line, part, shape, type Point } from './draw'
import { painted } from './painted'

/** Walls in short pieces, so that near and far ones never cover each other wrongly. */
const walls = (
  [
    [-3, -2, 3, -2], [-3, -2, -3, 2], [3, -2, 3, 2], [-3, 2, -1.6, 2], [-0.8, 2, 3, 2],
    [0.2, -2, 0.2, -0.6], [0.2, 0.3, 0.2, 2], [0.2, 0.3, 1.3, 0.3], [2.1, 0.3, 3, 0.3],
  ] as const
).flatMap(([x, y, x2, y2]) => {
  const n = Math.max(1, Math.round(Math.hypot(x2 - x, y2 - y) / 0.5))
  return Array.from({ length: n }, (_, i) => {
    const [a, b] = [i / n, (i + 1) / n]
    return { x: x + ((x2 - x) * (a + b)) / 2, y: y + ((y2 - y) * (a + b)) / 2, w: Math.max(0.06, Math.abs(x2 - x) / n / 2 + 0.03), d: Math.max(0.06, Math.abs(y2 - y) / n / 2 + 0.03) } // prettier-ignore
  })
}) // prettier-ignore
const block = (x: number, y: number, w: number, d: number, to: number, hue: number, sat: number, light: number, from = 0): Block => ({ x, y, w, d, to, from, hue, sat, light }) // prettier-ignore
const things = [
  // Living room: sofa, table, rug, plant
  block(-2.35, -0.4, 0.34, 0.95, 0.3, 172, 38, 46),
  block(-2.6, -0.4, 0.1, 0.95, 0.62, 172, 38, 40, 0.3),
  block(-1.35, -0.4, 0.3, 0.5, 0.24, 28, 48, 58),
  block(-2.6, -1.6, 0.17, 0.17, 0.75, 120, 38, 42),
  // Armrests, cushions and planter
  ...[-1, 1].flatMap((side) => [
    block(-2.35, -0.4 + side * 0.86, 0.35, 0.09, 0.49, 174, 48, 39, 0.3),
    block(-2.27, -0.4 + side * 0.38, 0.24, 0.36, 0.36, 170, 45, 60, 0.3),
  ]),
  block(-2.6, -1.6, 0.22, 0.22, 0.32, 16, 65, 63),
  block(-2.6, -1.6, 0.11, 0.11, 0.94, 98, 45, 58, 0.75),
  block(-1.35, -0.35, 0.14, 0.2, 0.28, 42, 50, 93, 0.24),
  // Kitchen
  block(-0.55, -1.72, 0.62, 0.2, 0.5, 40, 22, 88),
  block(-0.75, 0.95, 0.42, 0.28, 0.42, 28, 48, 62),
  // Bedroom
  block(1.9, -1.15, 0.6, 0.72, 0.28, 222, 42, 66),
  block(1.9, -1.7, 0.6, 0.12, 0.42, 38, 60, 94, 0.28),
  block(1.9, -0.92, 0.62, 0.51, 0.35, 206, 47, 50, 0.28),
  block(1.9, -1.32, 0.63, 0.1, 0.38, 192, 55, 73, 0.35),
  block(1.04, -1.55, 0.21, 0.2, 0.4, 23, 48, 59),
  block(1.04, -1.55, 0.12, 0.12, 0.65, 40, 82, 77, 0.4),
  // Bath
  block(2.45, 1.45, 0.4, 0.3, 0.3, 196, 40, 88),
  block(0.75, 1.65, 0.3, 0.2, 0.42, 40, 20, 90),
]
/** A flat plan stands up and becomes a house that people can look into. */
export const HouseCover = painted((c, t) => {
  const s = t % 9,
    up = part(s, 1, 2.6) - part(s, 8.3, 9),
    seen = part(s, 0, 1.6) - part(s, 8.3, 9)
  const view: View = { turn: 0.62 * seen + Math.sin(t * 0.35) * 0.16 * up, tilt: 1 - 0.38 * seen, size: 27 + 3 * up, cx: 160, cy: 90 + 11 * up } // prettier-ignore
  const to = projector(view)
  blocks(
    c,
    [{ x: 0, y: 0, w: 3.06, d: 2.06, from: -up * 0.2, to: 0, hue: 32, sat: 36, light: 78 }],
    view,
  )
  const floor = (x: number, y: number, x2: number, y2: number, color: string) =>
    shape(c, [to(x, y, 0), to(x2, y, 0), to(x2, y2, 0), to(x, y2, 0)], color)
  for (let i = -5; i <= 5; i++) {
    line(c, [to(i, -3.4, 0), to(i, 3.4, 0)], 0.5, '#ffffff1c')
    if (Math.abs(i) < 4) line(c, [to(-5, i, 0), to(5, i, 0)], 0.5, '#ffffff1c')
  }
  c.globalAlpha = 0.2 + up * 0.8
  floor(-3, -2, 0.2, 2, '#d9a873')
  for (let i = 1; i < 8; i++)
    line(c, [to(-3, -2 + i * 0.5, 0), to(0.2, -2 + i * 0.5, 0)], 0.5, '#b9854f')
  floor(0.2, -2, 3, 0.3, '#c8cfe2')
  floor(0.2, 0.3, 3, 2, '#a9d3d8')
  floor(-2.12, -1.2, -0.61, 0.44, '#d97554')
  floor(-2, -1.09, -0.72, 0.33, '#ffe3b2')
  for (let i = 0; i < 5; i++) floor(-1.94 + i * 0.27, -1.06, -1.89 + i * 0.27, 0.3, '#ef9d73')
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 3; j++)
      if ((i + j) % 2 === 0)
        floor(0.2 + i * 0.56, 0.31 + j * 0.56, 0.76 + i * 0.56, 0.87 + j * 0.56, '#d8eeee')
  c.globalAlpha = 1
  const stands = things.map((b, i) => {
    const on = part(s, 2.5 + i * 0.07, 2.9 + i * 0.07) - part(s, 7.9, 8.3)
    return { ...b, from: b.from! * on + (1 - on) * 0.001, to: 0.002 + b.to * on, on }
  })
  blocks(
    c,
    [
      ...walls.map((w) => ({
        ...w,
        to: 0.01 + up * (w.x > 2.95 || w.y > 1.95 ? 0.34 : 1.02),
        hue: 40,
        sat: 30 - up * 12,
        light: 95,
      })),
      ...stands.filter((b) => b.on > 0),
    ],
    view,
  )
  // Sizes along the plan
  c.globalAlpha = 1 - part(s, 0.9, 1.5) + part(s, 8.5, 9)
  const measure = (a: Point, b: Point) => {
    line(c, [a, b], 0.9, '#ffd27a')
    for (const [x, y] of [a, b]) line(c, [[x - 2, y - 2], [x + 2, y + 2]], 0.9, '#ffd27a') // prettier-ignore
  }
  measure(to(-3, 2.5, 0), to(3, 2.5, 0))
  measure(to(3.5, -2, 0), to(3.5, 2, 0))
  c.globalAlpha = 1
}, 6)
