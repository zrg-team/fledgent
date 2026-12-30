import { box, clamp, line, shadow, type Point } from './draw'
import { painted } from './painted'

const colors = ['#ffcf4a', '#ff7a59', '#58d0b5', '#7fa8ff', '#d58bff', '#ff8fb3', '#8fd76a', '#5fc9f0']
/** How each sound moves the loudspeaker: coin, blow, laser, water, bell, step, jump, wind. */
const sounds: ((p: number) => number)[] = [
  (p) => Math.sin(p * (p < 0.25 ? 70 : 105)) * (1 - p) ** 1.5,
  (p) => Math.sin(28 * Math.sqrt(p)) * (1 - p) ** 3 + Math.sin(p * 190) * (1 - p) ** 9 * 0.7,
  (p) => Math.sin(90 * p * (1 - p * 0.55)) * (1 - p),
  (p) => Math.sin(p * 40 + Math.sin(p * 22) * 3) * Math.sin(p * Math.PI) ** 2,
  (p) => (Math.sin(p * 88) + Math.sin(p * 131) * 0.5) * 0.66 * (1 - p) ** 2.2,
  (p) => Math.sin(p * 210) * Math.max(0, 1 - Math.abs(p - 0.14) * 9) + Math.sin(p * 160) * Math.max(0, 1 - Math.abs(p - 0.5) * 8) * 0.7, // prettier-ignore
  (p) => Math.sin(24 * p + 60 * p * p) * (1 - p) ** 0.8 * Math.min(1, p * 14),
  (p) => Math.sin(p * 230) * Math.sin(p * 61) * Math.sin(p * Math.PI) ** 1.4 * 0.8,
]
const order = [0, 5, 6, 2, 1, 5, 4, 3, 0, 6, 7, 1],
  beat = 0.62
/** Small sounds for a game, each on its own key. */
export const PadsCover = painted((c, t) => {
  const now = Math.floor(t / beat),
    since = (t % beat) / beat,
    live = order[now % order.length]!
  shadow(c, () => box(c, 28, 12, 264, 156, 13, '#262b38'), 18, 9, '#00000077')
  box(c, 38, 22, 244, 46, 7, '#11151d')
  for (let i = 0; i < 11; i++)
    line(
      c,
      [
        [60 + i * 20, 22],
        [60 + i * 20, 68],
      ],
      0.6,
      '#ffffff14',
    )
  for (const y of [33, 57])
    line(
      c,
      [
        [38, y],
        [282, y],
      ],
      0.6,
      '#ffffff14',
    )
  const wave = sounds[live]!,
    shown = clamp(since * 2.2)
  const points: Point[] = Array.from({ length: Math.max(2, Math.round(shown * 170)) }, (_, i) => [46 + (i / 170) * 228, 45 - wave(i / 170) * 17]) // prettier-ignore
  line(c, [[46, 45], [274, 45]], 0.7, '#ffffff24') // prettier-ignore
  line(c, points, 4.5, colors[live]! + '40')
  line(c, points, 1.5, colors[live]!)
  for (let i = 0; i < 8; i++) {
    const x = 38 + (i % 4) * 62.6,
      y = 78 + Math.floor(i / 4) * 41,
      ago = [0, 1, 2].find((n) => order[(now - n + order.length * 99) % order.length] === i),
      light = ago === undefined ? 0 : clamp(1 - (ago + since) * 0.62),
      push = ago === 0 ? clamp(1 - since * 5) * 1.6 : 0
    if (light > 0.35) {
      c.save()
      c.shadowColor = colors[i]!
      c.shadowBlur = 26 * light * c.getTransform().a * 0.5
      box(c, x + push, y + push, 56 - push * 2, 35 - push * 2, 7, colors[i]!)
      c.restore()
    }
    box(c, x + push, y + push, 56 - push * 2, 35 - push * 2, 7, `color-mix(in srgb, ${colors[i]} ${Math.round(20 + light * 80)}%, #1a1f2a)`) // prettier-ignore
    const sign: Point[] = Array.from({ length: 34 }, (_, k) => [
      x + 11 + k,
      y + 17.5 - sounds[i]!(k / 33) * 9,
    ])
    line(c, sign, 1.6, light > 0.5 ? '#1a1f2a' : colors[i]!)
  }
}, 4.21)
