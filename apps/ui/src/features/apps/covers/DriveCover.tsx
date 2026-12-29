import { chance, dot, mix, shape, type Ctx, type Point } from './draw'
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
      '#2f8f73',
    )
    shape(
      c,
      [
        [x - s * wide, y - s * low],
        [x, y - s * high],
        [x - s * wide * 0.15, y - s * low],
      ],
      '#4bb58c',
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
  sky.addColorStop(0, '#5b6fd6')
  sky.addColorStop(0.6, '#e88fa6')
  sky.addColorStop(1, '#ffd29a')
  c.fillStyle = sky
  c.fillRect(0, 0, 320, horizon + 2)
  dot(c, 214 - slope * 6, 58, 17, '#fff1c9')
  for (const [move, high, color] of [
    [3, 30, '#9a7fb8'],
    [6, 19, '#6d6aa6'],
  ] as const)
    for (let i = -1; i < 7; i++) {
      const x = i * 62 - ((((base * move) % 62) + 62) % 62) + (high > 20 ? 20 : 0),
        top = horizon - high * (0.6 + chance((i + 9) * high) * 0.6)
      shape(
        c,
        [
          [x, horizon + 1],
          [x + 34, top],
          [x + 74, horizon + 1],
        ],
        color,
      )
    }
  c.fillStyle = '#57b57f'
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
    c.fillStyle = '#5fbf87'
    c.fillRect(0, y2, 320, place(z, 0)[1] - y2)
  })
  each((z, z2, even) => strip(z, z2, -3.1, 3.1, even ? '#f3efe4' : '#e4604f'))
  each((z, z2) => strip(z, z2, -2.75, 2.75, '#4a4c68'))
  each((z, z2, even) => even && strip(z, z2, -0.1, 0.1, '#f3efe4'))
  for (let i = far; i >= 1; i--) {
    const id = first + i,
      z = id - gone + 0.6
    if (z < 1.6) continue
    for (const side of [-1, 1]) {
      const luck = chance(id * 2 + (side > 0 ? 1 : 0))
      if (luck > 0.45) continue
      const [x, y] = place(z, side * (4.4 + luck * 14))
      tree(c, x, y, (150 / z) * (0.85 + luck), chance(id * 7 + side))
    }
    if (id % 7 < 3 && z > 3.4) {
      const [x, y] = place(z, Math.sin(Math.floor(id / 7) * 2.3) * 1.5),
        s = (150 / z) * 0.34,
        turn = Math.cos(t * 4 + id)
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
    y = 160 + Math.sin(t * 22) * 0.4
  const p = (px: number, py: number): Point => [x + px + lean * (py < -10 ? 1 : 0), y + py]
  c.fillStyle = '#00000038'
  c.beginPath()
  c.ellipse(x, y + 7, 31, 4.5, 0, 0, Math.PI * 2)
  c.fill()
  shape(c, [p(-25, -2), p(-15, -2), p(-15, 8), p(-25, 8)], '#20222f')
  shape(c, [p(15, -2), p(25, -2), p(25, 8), p(15, 8)], '#20222f')
  shape(c, [p(-26, -12), p(26, -12), p(28, 3), p(-28, 3)], '#ff8b3d')
  shape(c, [p(-26, -12), p(-17, -26), p(17, -26), p(26, -12)], '#ffa75e')
  shape(c, [p(-19, -13), p(-13, -23), p(13, -23), p(19, -13)], '#34406b')
  shape(c, [p(-19, -13), p(-13, -23), p(-2, -23), p(-7, -13)], '#5a6da5')
  shape(c, [p(-25, -8), p(-15, -8), p(-15, -3), p(-25, -3)], '#ff4d4d')
  shape(c, [p(15, -8), p(25, -8), p(25, -3), p(15, -3)], '#ff4d4d')
}, 2.6)
