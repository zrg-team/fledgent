import { box, chance, dot, mix, shape, type Ctx, type Point } from './draw'
import { painted } from './painted'

const horizon = 74,
  far = 46
/** The road bends slowly. Everything that stands next to it bends with it. */
const bend = (z: number) => Math.sin(z * 0.045) * 7 + Math.sin(z * 0.021 + 1) * 9

function tree(c: Ctx, x: number, y: number, s: number, kind: number) {
  if (kind > 0.72) {
    shape(c, [[x - s * 0.7, y], [x - s * 0.3, y - s * 0.75], [x + s * 0.25, y - s * 0.6], [x + s * 0.7, y]], '#9c8fb4') // prettier-ignore
    shape(
      c,
      [
        [x - s * 0.7, y],
        [x - s * 0.3, y - s * 0.75],
        [x - s * 0.05, y],
      ],
      '#b9adcc',
    )
    return
  }
  shape(c, [[x - s * 0.1, y], [x + s * 0.1, y], [x + s * 0.1, y - s * 0.5], [x - s * 0.1, y - s * 0.5]], '#7a4b3a') // prettier-ignore
  for (const [low, high, wide] of [
    [0.35, 1.4, 0.68],
    [0.9, 2, 0.52],
  ] as const) {
    shape(
      c,
      [
        [x - s * wide, y - s * low],
        [x, y - s * high],
        [x + s * wide, y - s * low],
      ],
      '#214964',
    )
    shape(
      c,
      [
        [x - s * wide, y - s * low],
        [x, y - s * high],
        [x - s * wide * 0.15, y - s * low],
      ],
      '#428985',
    )
  }
}
/** A small car drives through a low-poly valley and picks up crystals. */
export const DriveCover = painted((c, t) => {
  const gone = t * 11,
    base = bend(gone),
    slope = bend(gone + 1.5) - base
  const place = (z: number, side: number): Point => {
    const scale = 150 / z
    return [160 + (bend(gone + z) - base - slope * z * 0.35 + side) * scale, horizon + 3.1 * scale]
  }
  const sky = c.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#5348a5')
  sky.addColorStop(0.6, '#ff8295')
  sky.addColorStop(1, '#ffd29a')
  c.fillStyle = sky
  c.fillRect(0, 0, 320, horizon + 2)
  const sun = 218 - slope * 6
  const light = c.createRadialGradient(sun, 47, 16, sun, 47, 68)
  light.addColorStop(0, '#ffd89e99')
  light.addColorStop(1, '#ff947c00')
  c.fillStyle = light
  c.fillRect(0, 0, 320, horizon)
  dot(c, sun, 47, 23, '#fff2bb')
  for (let i = 0; i < 12; i++)
    box(c, chance(i) * 320, 8 + chance(i + 21) * 46, 10 + chance(i + 18) * 42, 1.4, 1, '#ffedde66')
  for (const [move, high, color] of [
    [3, 30, '#ad6595'],
    [6, 19, '#554c88'],
  ] as const)
    for (let i = -1; i < 7; i++) {
      const x = i * 62 - ((((base * move) % 62) + 62) % 62) + (high > 20 ? 20 : 0),
        peak = i + Math.floor((base * move) / 62),
        top = horizon - high * (0.6 + chance((peak + 9) * high) * 0.6)
      shape(
        c,
        [
          [x, horizon + 1],
          [x + 34, top],
          [x + 74, horizon + 1],
        ],
        color,
      )
      shape(
        c,
        [
          [x + 34, top],
          [x + 47, horizon],
          [x + 74, horizon],
        ],
        high > 20 ? '#f89994' : '#826099',
      )
    }
  c.fillStyle = '#428e84'
  c.fillRect(0, horizon, 320, 180 - horizon)
  // From far to near. One layer after the other, or thin lines of grass show through the road.
  const first = Math.floor(gone)
  const each = (paint: (z: number, z2: number, even: boolean) => void) => {
    for (let i = far; i >= 1; i--) {
      const z = first + i - gone + 0.6
      if (z >= 1.2) paint(z, z + 1.06, (first + i) % 4 < 2)
    }
  }
  const strip = (z: number, z2: number, from: number, to: number, color: string) =>
    shape(c, [place(z, from), place(z, to), place(z2, to), place(z2, from)], color)
  each((z, z2, even) => {
    const y2 = place(z2, 0)[1]
    if (!even) return
    c.fillStyle = '#53a487'
    c.fillRect(0, y2, 320, place(z, 0)[1] - y2)
  })
  each((z, z2, even) => strip(z, z2, -3.1, 3.1, even ? '#f3efe4' : '#e4604f'))
  each((z, z2) => strip(z, z2, -2.75, 2.75, '#4a4c68'))
  const haze = c.createLinearGradient(0, horizon, 0, horizon + 42)
  haze.addColorStop(0, '#ffbc9b')
  haze.addColorStop(1, '#ffd29100')
  c.fillStyle = haze
  c.fillRect(0, horizon, 320, 42)
  each((z, z2, even) => even && strip(z, z2, -0.1, 0.1, '#f3efe4'))
  for (let i = far; i >= 1; i--) {
    const id = first + i,
      z = id - gone + 0.6
    if (z < 1.6) continue
    for (const side of [-1, 1]) {
      const luck = chance(id * 2 + (side > 0 ? 1 : 0))
      if (luck > 0.45) continue
      const [x, y] = place(z, side * (4.4 + luck * 14))
      c.globalAlpha = Math.min(1, (far - z) / 18 + 0.12)
      tree(c, x, y, (150 / z) * (0.85 + luck), chance(id * 7 + side))
      c.globalAlpha = 1
    }
    if (id % 7 < 3 && z > 3.4) {
      const [x, y] = place(z, Math.sin(Math.floor(id / 7) * 2.3) * 1.5),
        s = (150 / z) * 0.34,
        turn = 0.42 + 0.58 * Math.abs(Math.cos(t * 4 + id))
      const up = y - s * 1.7
      shape(c, [[x, up - s * 1.3], [x + s * 0.8 * turn, up], [x, up + s * 1.3], [x - s * 0.8 * turn, up]], '#7df3ff') // prettier-ignore
      shape(
        c,
        [
          [x, up - s * 1.3],
          [x + s * 0.8 * turn, up],
          [x, up + s * 1.3],
        ],
        '#c9fbff',
      )
    }
  }
  // The car
  const lean = slope * 1.6,
    x = 160 + mix(0, slope * 9, 0.6),
    y = 157 + Math.sin(t * 22) * 0.4
  const p = (px: number, py: number): Point => [x + px + lean * (py < -10 ? 1 : 0), y + py]
  c.fillStyle = '#00000038'
  c.beginPath()
  c.ellipse(x, y + 7, 31, 4.5, 0, 0, Math.PI * 2)
  c.fill()
  shape(c, [p(-25, -2), p(-15, -2), p(-15, 8), p(-25, 8)], '#20222f')
  shape(c, [p(15, -2), p(25, -2), p(25, 8), p(15, 8)], '#20222f')
  shape(c, [p(-30, -10), p(-19, -29), p(19, -29), p(30, -10), p(27, 5), p(-27, 5)], '#d43a46')
  shape(c, [p(-30, -10), p(-19, -29), p(19, -29), p(30, -10)], '#ff9e4c')
  shape(c, [p(-21, -14), p(-15, -26), p(15, -26), p(21, -14)], '#25284d')
  shape(c, [p(-19, -16), p(-14, -25), p(2, -25), p(-5, -16)], '#59528a')
  shape(c, [p(-30, -10), p(30, -10), p(27, -1), p(-27, -1)], '#352540')
  box(c, x - 28, y - 13, 56, 2, 1, '#ffe28a')
  for (const side of [-1, 1]) {
    box(c, x + side * 22 - 6, y - 8, 12, 5, 1, '#ff4258')
    box(c, x + side * 22 - 5, y - 7, 10, 2, 1, '#fff4b3')
    box(c, x + side * 19 - 3, y + 2, 6, 3, 1, '#241f39')
    box(c, x + side * 29 - 3, y - 16, 6, 4, 1, '#fa6953')
  }
  box(c, x - 6, y - 6, 12, 6, 1, '#ffda96')
  box(c, x - 25, y, 50, 1, 0, '#fd7851')
}, 2.6)
