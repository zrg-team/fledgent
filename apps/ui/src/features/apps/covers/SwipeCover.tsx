import { box, clamp, digits, dot, line, part, shadow, shape, words, type Ctx, type Point } from './draw'
import { painted } from './painted'

const colors = [
  ['#ff7a4d', '#fff3e6'],
  ['#fff1dc', '#22323f'],
  ['#1f6f78', '#f3fbf6'],
  ['#ffd166', '#2d2a26'],
  ['#fff1dc', '#22323f'],
] as const
const size = 118,
  gap = 7
/** One line of hills runs through all pictures, so a finger wants to know how it goes on. */
const hill = (x: number) => 84 - Math.sin(x * 0.019 + 0.5) * 15 - Math.sin(x * 0.043) * 6
function card(c: Ctx, i: number) {
  const [paper, ink] = colors[i % 5]!
  box(c, 0, 0, size, size, 6, paper)
  c.save()
  c.beginPath()
  c.roundRect(0, 0, size, size, 6)
  c.clip()
  const top: Point[] = Array.from({ length: 31 }, (_, k) => [k * 4, hill(i * size + k * 4)])
  const sun = i === 0 ? '#ffe7ae' : '#ff915f'
  dot(c, 81, 48, 26, sun)
  for (let j = 0; j < 4; j++) box(c, 48 + 7 * j, 51 + 5 * j, 74, 2, 0, paper)
  // A panorama continues across the gutters.
  shape(c, [...top, [size, size], [0, size]], '#428987')
  shape(c, [...top.map(([x, y]) => [x, y + 12] as const), [size, size], [0, size]], '#18485d')
  if (i % 2 === 1) {
    shape(
      c,
      [
        [0, 97],
        [28, 86],
        [68, 101],
        [118, 93],
        [118, 118],
        [0, 118],
      ],
      '#3aafad',
    )
    shape(
      c,
      [
        [38, 91],
        [67, 91],
        [61, 97],
        [44, 97],
      ],
      '#102e49',
    )
    shape(
      c,
      [
        [53, 60],
        [53, 89],
        [34, 89],
      ],
      '#da5841',
    )
    shape(
      c,
      [
        [56, 68],
        [56, 89],
        [70, 89],
      ],
      '#ffbc68',
    )
    for (let k = 0; k < 4; k++) box(c, 41 + (k % 2) * 6, 100 + 4 * k, 18 - k * 3, 1, 0, '#fff9ce')
  } else {
    for (let k = 0; k < 10; k++) {
      const x = 7 + 11 * k,
        y = hill(i * size + x) + 16
      shape(
        c,
        [
          [x - 10, y],
          [x, y - 18 - ((k * 13) % 25)],
          [x + 10, y],
        ],
        '#18485d',
      )
    }
  }
  for (const [x, y] of [
    [51, 24],
    [61, 18],
    [78, 30],
  ] as const)
    line(
      c,
      [
        [x - 4, y - 2],
        [x, y],
        [x + 4, y - 3],
      ],
      1.4,
      ink,
    )
  if (i === 0) words(c, 11, 12, [32, 54, 34], ink, 10, 6)
  else {
    digits(c, String(i).padStart(2, '0'), 10, 18, 19, ink, 'left')
    words(c, 11, 33, [33, 24], ink, 6, 3)
  }
  c.restore()
}
/** Pictures for a post that people swipe through. */
export const SwipeCover = painted((c, t) => {
  const s = t % 10,
    go =
      [0, 1, 2, 3].reduce((n, i) => n + part(s, 1 + i * 1.9, 1.55 + i * 1.9), 0) - part(s, 9.2, 9.9) * 4
  const step = size + gap
  for (let i = 0; i < 5; i++) {
    const x = 101 + (i - go) * step
    if (x > 330 || x < -130) continue
    const near = 1 - clamp(Math.abs(i - go)) * 0.08
    c.save()
    c.translate(x + size / 2, 22 + size / 2)
    c.scale(near, near)
    c.translate(-size / 2, -size / 2)
    shadow(c, () => box(c, 0, 0, size, size, 6, '#fff'), 14, 6, '#00000050')
    card(c, i)
    c.restore()
  }
  for (let i = 0; i < 5; i++) {
    const on = 1 - clamp(Math.abs(i - go))
    box(c, 138 + i * 9.6 - on * 2, 156, 5 + on * 5, 5, 2.5, on > 0.5 ? '#ffffff' : '#ffffff66')
  }
  // A thumb
  const swipe = ((s - 1 + 2.2) % 1.9) - 0.3,
    live = s > 0.7 && s < 7.5 ? part(swipe, -0.3, 0) - part(swipe, 0.45, 0.7) : 0
  if (live > 0) dot(c, 218 - part(swipe, 0, 0.55) * 78, 118, 11, `rgba(255,255,255,${live * 0.6})`)
}, 2.65)
