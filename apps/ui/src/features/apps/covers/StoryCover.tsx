import { at, box, chance, dot, part, shape, type Ctx, type Point } from './draw'
import { painted } from './painted'

const wave = (c: Ctx, y: number, high: number, long: number, move: number, color: string) => {
  const top: Point[] = Array.from({ length: 41 }, (_, i) => [i * 8, y + Math.sin((i * 8 + move) / long) * high + Math.sin((i * 8 - move * 0.6) / (long * 0.43)) * high * 0.35]) // prettier-ignore
  shape(c, [...top, [320, 180], [0, 180]], color)
}
/** A bedtime story: a small boat at night, and somebody large swims below it. */
export const StoryCover = painted((c, t) => {
  for (let i = 0; i < 46; i++) dot(c, chance(i) * 320, chance(i + 60) * 88, 0.5 + chance(i + 9) * 0.7, `rgba(255,248,220,${0.45 + Math.sin(t * 1.6 + i * 2) * 0.35})`) // prettier-ignore
  const glow = c.createRadialGradient(236, 46, 10, 236, 46, 74)
  glow.addColorStop(0, '#fff2c266')
  glow.addColorStop(1, '#fff2c200')
  c.fillStyle = glow
  c.fillRect(150, 0, 170, 130)
  dot(c, 236, 46, 21, '#ffefbd')
  dot(c, 229, 41, 4.5, '#f2dc9c')
  dot(c, 243, 53, 3, '#f2dc9c')
  // Hills and a lighthouse whose light goes round
  shape(c, [[0, 112], [0, 88], [34, 76], [66, 90], [104, 82], [150, 112]], '#243a66') // prettier-ignore
  const beam = Math.sin(t * 0.9)
  c.globalAlpha = 0.16 + Math.abs(beam) * 0.16
  shape(
    c,
    [
      [36, 61],
      [36 + beam * 190, 30],
      [36 + beam * 190, 74],
    ],
    '#ffe9a6',
  )
  c.globalAlpha = 1
  shape(
    c,
    [
      [31, 80],
      [33, 62],
      [39, 62],
      [41, 80],
    ],
    '#e9e2d0',
  )
  box(c, 32.5, 56, 7, 6, 1.5, '#ffd76a')
  shape(
    c,
    [
      [31, 56],
      [36, 50],
      [41, 56],
    ],
    '#c8553d',
  )
  wave(c, 108, 2.4, 26, t * 9, '#2a4d7e')
  // The whale
  const swim = ((t * 13 + 150) % 520) - 100
  c.save()
  c.globalAlpha = 0.95
  c.translate(swim, 148 + Math.sin(t * 0.8) * 3)
  c.fillStyle = '#5b86bd'
  c.beginPath()
  c.moveTo(48, 0)
  c.bezierCurveTo(44, -19, 6, -23, -26, -8)
  c.bezierCurveTo(-36, -4, -44, -4, -50, -6 + Math.sin(t * 2) * 3)
  c.lineTo(-62, -17 + Math.sin(t * 2) * 5)
  c.lineTo(-59, -3 + Math.sin(t * 2) * 4)
  c.lineTo(-64, 9 + Math.sin(t * 2) * 5)
  c.lineTo(-49, 2 + Math.sin(t * 2) * 3)
  c.bezierCurveTo(-28, 14, 30, 20, 48, 0)
  c.fill()
  c.fillStyle = '#a9c6e4'
  c.beginPath()
  c.moveTo(47, 2)
  c.bezierCurveTo(30, 18, -4, 15, -20, 8)
  c.bezierCurveTo(4, 9, 28, 8, 47, 2)
  c.fill()
  dot(c, 32, -4, 1.7, '#14243f')
  c.restore()
  // The boat, with a lamp
  const y = 107 + Math.sin(t * 1.3) * 2.4
  at(
    c,
    168,
    y,
    () => {
      const warm = c.createRadialGradient(19, -13, 1, 19, -13, 30)
      warm.addColorStop(0, '#ffd27a99')
      warm.addColorStop(1, '#ffd27a00')
      c.fillStyle = warm
      c.fillRect(-14, -44, 66, 60)
      shape(c, [[-1, -3], [-1, -45], [1.5, -45], [1.5, -3]], '#7a4a33') // prettier-ignore
      shape(
        c,
        [
          [3, -43],
          [3, -9],
          [26, -12],
        ],
        '#f6ead0',
      )
      shape(
        c,
        [
          [-3, -39],
          [-3, -9],
          [-20, -11],
        ],
        '#e4573d',
      )
      shape(
        c,
        [
          [-29, -5],
          [29, -5],
          [20, 7],
          [-19, 7],
        ],
        '#a5613f',
      )
      shape(
        c,
        [
          [-29, -5],
          [29, -5],
          [27.5, -2],
          [-27.5, -2],
        ],
        '#cf8757',
      )
      dot(c, 19, -12, 2.6, '#ffe9a6')
      dot(c, -11, -10, 3.4, '#f2c79b')
      shape(
        c,
        [
          [-16, -5],
          [-11, -8],
          [-6, -5],
        ],
        '#3f6fb0',
      )
    },
    Math.sin(t * 1.3 + 0.8) * 0.05,
  )
  c.globalAlpha = 0.72
  wave(c, 118, 2.8, 31, -t * 14, '#1f3f6d')
  c.globalAlpha = 1
  // The words of the voice, one after the other
  const s = t % 3.2
  box(c, 92, 158, 136, 14, 7, '#0b1530cc')
  for (const [i, x, w] of [[0, 102, 26], [1, 133, 34], [2, 172, 18], [3, 195, 24]] as const)
    box(c, x, 163, w, 4, 2, part(s, i * 0.7, i * 0.7 + 0.12) - part(s, i * 0.7 + 0.7, i * 0.7 + 0.8) > 0.5 ? '#ffd76a' : '#ffffffcc') // prettier-ignore
}, 13.6)
