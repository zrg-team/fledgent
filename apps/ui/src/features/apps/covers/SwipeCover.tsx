import { box, clamp, digits, dot, part, shadow, shape, words, type Ctx, type Point } from './draw'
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
  const top: Point[] = Array.from({ length: 20 }, (_, k) => [k * 6.4, hill(i * size + k * 6.4)])
  shape(c, [...top, [size, size], [0, size]], ink + '2e')
  shape(c, [...top.map(([x, y]) => [x, y + 15] as const), [size, size], [0, size]], ink + '40')
  c.restore()
  if (i % 5 === 0) {
    words(c, 11, 16, [84, 70, 50], ink, 14, 9)
    dot(c, 96, 68, 9, '#ffd166')
  } else {
    digits(c, String(i % 5), 11, 24, 26, ink, 'left')
    words(c, 11, 42, [72, 56], ink, 9, 5)
    words(c, 11, 62, [i % 2 ? 60 : 78, 44], ink + '88', 7, 3)
  }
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
  const swipe = (s - 1) % 1.9,
    live = s > 0.7 && s < 7.5 ? part(swipe, -0.3, 0) - part(swipe, 0.45, 0.7) : 0
  if (live > 0) dot(c, 218 - part(swipe, 0, 0.55) * 78, 118, 11, `rgba(255,255,255,${live * 0.6})`)
}, 1.25)
