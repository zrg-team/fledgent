import { at, box, chance, dot, line, shadow, shape, words, type Ctx } from './draw'
import { painted } from './painted'

export const ink = '#11192e',
  paper = '#fff7e3',
  mint = '#6aefcb',
  sun = '#ffd060',
  rose = '#ff7166',
  sky = '#71caff',
  iris = '#b59aff'

export function scene(light: string, dark: string, paint: (c: Ctx, t: number) => void) {
  return painted((c, t) => {
    const g = c.createLinearGradient(50, 0, 235, 180)
    g.addColorStop(0, light)
    g.addColorStop(1, dark)
    c.fillStyle = g
    c.fillRect(0, 0, 320, 180)
    paint(c, t)
  }, 1.2)
}

export function card(c: Ctx, x: number, y: number, w: number, h: number, color = paper, r = 6) {
  shadow(c, () => box(c, x, y, w, h, r, color))
}

export function wave(c: Ctx, x: number, y: number, w: number, h: number, t: number, color: string) {
  for (let i = 0; i < w / 4; i++) {
    const a = 2 + h * (0.12 + 0.88 * chance(i)) * (0.65 + 0.35 * Math.sin(i * 0.38 - t * 4))
    box(c, x + i * 4, y - a, 2.5, a * 2, 2, color)
  }
}

export function vista(c: Ctx, x: number, y: number, w: number, h: number, t: number, night = false) {
  at(c, x, y, () => {
    c.beginPath()
    c.roundRect(0, 0, w, h, 3)
    c.clip()
    c.scale(w / 160, h / 90)
    const g = c.createLinearGradient(0, 0, 0, 80)
    g.addColorStop(0, night ? '#3a3485' : '#ff7569')
    g.addColorStop(1, night ? '#e69ad2' : '#ffd99c')
    c.fillStyle = g
    c.fillRect(0, 0, 160, 90)
    dot(c, 107 + 8 * Math.sin(t), 31, 18, night ? paper : '#fff4ad')
    for (let i = 0; i < 6; i++) box(c, ((i * 77 + t * 6) % 200) - 26, 9 + i * 6, 21, 1.3, 1, '#ffffff80')
    shape(
      c,
      [
        [0, 49],
        [27, 23],
        [61, 55],
        [90, 41],
        [118, 57],
        [144, 30],
        [160, 42],
        [160, 90],
        [0, 90],
      ],
      night ? '#6e5999' : '#b14f68',
    )
    shape(
      c,
      [
        [0, 55],
        [24, 45],
        [65, 69],
        [93, 59],
        [117, 63],
        [160, 44],
        [160, 90],
        [0, 90],
      ],
      '#473763',
    )
    shape(
      c,
      [
        [0, 58],
        [39, 68],
        [62, 79],
        [115, 68],
        [160, 61],
        [160, 90],
        [0, 90],
      ],
      ink,
    )
    for (const [i, j] of [
      [12, 67],
      [30, 73],
      [138, 71],
      [155, 62],
    ])
      shape(
        c,
        [
          [i - 7, j],
          [i, j - 27],
          [i + 7, j],
        ],
        ink,
      )
  })
}
export function sheet(c: Ctx, x: number, y: number, color: string) {
  card(c, x, y, 92, 126)
  words(c, x + 11, y + 14, [45], color, 0, 7)
  for (let i = 0; i < 3; i++) words(c, x + 11, y + 31 + i * 30, [67, 70, 42 + i * 7], '#9ba4b7', 7, 3)
}
export function phone(c: Ctx, x: number, y: number, color: string, t: number) {
  card(c, x, y, 71, 139, ink, 12)
  box(c, x + 4, y + 4, 63, 131, 9, paper)
  box(c, x + 25, y + 7, 21, 4, 3, ink)
  vista(c, x + 9, y + 19, 53, 52, t, color === iris)
  words(c, x + 10, y + 79, [44, 51, 32], '#58647a', 7, 3)
  box(c, x + 9, y + 109, 53, 17, 6, color)
  line(
    c,
    [
      [x + 28, y + 130],
      [x + 43, y + 130],
    ],
    2,
    ink,
  )
}
export function check(c: Ctx, x: number, y: number, r: number, color = mint) {
  dot(c, x, y, r, color)
  line(
    c,
    [
      [x - r * 0.5, y],
      [x - r * 0.13, y + r * 0.35],
      [x + r * 0.52, y - r * 0.37],
    ],
    r * 0.2,
    ink,
  )
}
export function arrow(c: Ctx, x: number, y: number, color: string) {
  line(
    c,
    [
      [x - 12, y],
      [x + 12, y],
      [x + 4, y - 8],
    ],
    3,
    color,
  )
  line(
    c,
    [
      [x + 4, y + 8],
      [x + 12, y],
    ],
    3,
    color,
  )
}
