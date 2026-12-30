import { blocks, projector, type Block, type View } from './boxes'
import { chance, line, mix, part, shape } from './draw'
import { painted } from './painted'

const river = (x: number) => Math.sin(x * 0.42 + 0.6) * 1.5 + 1.3
const houses = Array.from({ length: 15 * 13 }, (_, i) => {
  const x = (i % 15) - 7,
    y = Math.floor(i / 15) - 6
  const luck = chance(i + 3),
    middle = Math.max(0, 1 - Math.hypot(x + 1, y + 2.4) / 6)
  // A real street plan has gaps, and nothing stands in the water or in the park.
  if (
    (x === 0 && y === -1) ||
    Math.abs(y - river(x)) < 1.15 ||
    luck < 0.1 ||
    (x > 2 && x < 6 && y < -2)
  )
    return []
  const w = 0.3 + chance(i + 90) * 0.12,
    d = 0.3 + chance(i + 170) * 0.12
  return [{ x: x + (luck - 0.5) * 0.12, y, w, d, high: 0.3 + luck * 0.5 + middle ** 2 * 3.1 * (0.5 + chance(i + 55)), far: Math.hypot(x, y) }] // prettier-ignore
}).flat()
const trees = Array.from({ length: 16 }, (_, i) => ({
  x: 2.7 + chance(i) * 3,
  y: -5.8 + chance(i + 30) * 3,
}))

/** A white model of a town grows out of its map and turns. */
export const CityCover = painted((c, t) => {
  const s = t % 14,
    view: View = { turn: 0.55 + t * 0.09, tilt: 0.54, size: 15.6, cx: 160, cy: 93 }
  const to = projector(view)
  // The round plate that it stands on
  const ring = (r: number, z: number) => Array.from({ length: 56 }, (_, i) => to(Math.cos((i / 28) * Math.PI) * r, Math.sin((i / 28) * Math.PI) * r, z)) // prettier-ignore
  shape(c, ring(8.4, -0.65), '#13273a')
  shape(c, ring(8.4, -0.2), '#8ba1ae')
  shape(c, ring(8.4, 0), '#e7e2d6')
  c.save()
  c.beginPath()
  for (const [x, y] of ring(8.4, 0)) c.lineTo(x, y)
  c.clip()
  for (let i = -8; i < 8; i++) {
    const k = i + 0.5
    line(c, [to(k, -9, 0), to(k, 9, 0)], i % 4 === 0 ? 2.4 : 1, '#aabdc6')
    line(c, [to(-9, k, 0), to(9, k, 0)], i % 3 === 0 ? 2.2 : 1, '#aabdc6')
  }
  const bank = (off: number) => Array.from({ length: 41 }, (_, i) => to(-10 + i / 2, river(-10 + i / 2) + off, 0)) // prettier-ignore
  shape(c, [...bank(-1), ...bank(1).reverse()], '#fff6dc')
  shape(c, [...bank(-0.8), ...bank(0.8).reverse()], '#479cbb')
  shape(c, [...bank(-0.65), ...bank(0.8).reverse()], '#6bced8')
  shape(c, [to(2.4, -7, 0), to(6, -7, 0), to(6, -2.4, 0), to(2.4, -2.4, 0)], '#b4d3a0')
  c.restore()
  const all: Block[] = houses
    .filter((h) => h.far < 7.7)
    .map((h) => {
      const up = part(s, 0.2 + h.far * 0.2, 1.1 + h.far * 0.2) - part(s, 13.2, 13.9)
      return { ...h, to: 0.02 + h.high * up, hue: 209, sat: 26, light: mix(92, 98, h.high / 3) }
    })
  // One building that is worth a visit
  all.push({ x: 0.2, y: -1.05, w: 0.34, d: 0.34, to: 0.02 + 3.9 * (part(s, 2.4, 3.6) - part(s, 13.2, 13.9)), hue: 16, sat: 82, light: 62 }) // prettier-ignore
  for (const tree of trees)
    if (Math.hypot(tree.x, tree.y) < 7.6)
      all.push({ ...tree, w: 0.16, d: 0.16, to: 0.42, hue: 128, sat: 32, light: 50 })
  all.push({ x: -3, y: river(-3), w: 0.16, d: 1.05, from: 0.12, to: 0.2, hue: 30, sat: 20, light: 74 })
  all.push({
    x: 3.2,
    y: river(3.2),
    w: 0.16,
    d: 1.05,
    from: 0.12,
    to: 0.2,
    hue: 30,
    sat: 20,
    light: 74,
  })
  blocks(c, all, view, (b) => {
    if (b.to < 1.1) return
    // Recessed roofs and bands of windows on the two faces towards us.
    const faceX = Math.sign(Math.sin(view.turn)) * b.w,
      faceY = Math.sign(Math.cos(view.turn)) * b.d
    for (let z = 0.4; z < b.to - 0.22; z += 0.38)
      line(
        c,
        [
          to(b.x - faceX, b.y + faceY, z),
          to(b.x + faceX, b.y + faceY, z),
          to(b.x + faceX, b.y - faceY, z),
        ],
        0.85,
        '#18356055',
      )
    shape(
      c,
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) => to(b.x + x! * b.w * 0.65, b.y + y! * b.d * 0.65, b.to)),
      '#263c5338',
    )
  })
}, 6)
