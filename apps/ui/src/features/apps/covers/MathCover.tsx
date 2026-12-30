import { box, dot, line, type Point } from './draw'
import { painted } from './painted'

const turn = Math.PI * 2
const radius = 46
const wave = (p: number): Point => [136 + p * 166, 90 - radius * Math.sin(p * 2 * turn)]
const points = Array.from({ length: 169 }, (_, i) => wave(i / 168))

/** The height of the turning radius and the tip of the sine wave always agree. */
export const MathCover = painted((c, t) => {
  for (let x = 8; x < 320; x += 16) box(c, x, 0, 0.6, 180, 0, '#34445b99')
  for (let y = 10; y < 180; y += 16) box(c, 0, y, 320, 0.6, 0, '#34445b99')
  const p = (t % 10) / 10,
    a = p * turn * 2,
    end = wave(p)
  const tip: Point = [68 + radius * Math.cos(a), end[1]]
  line(
    c,
    [
      [14, 90],
      [306, 90],
    ],
    1,
    '#97b1c4',
  )
  for (const x of [68, 136])
    line(
      c,
      [
        [x, 30],
        [x, 150],
      ],
      1,
      '#97b1c4',
    )
  c.beginPath()
  c.arc(68, 90, radius, 0, turn)
  c.lineWidth = 2.6
  c.strokeStyle = '#55e2da'
  c.stroke()
  c.fillStyle = '#41c0c819'
  c.fill()
  line(c, points, 2, '#ff766342')
  line(c, [...points.slice(0, Math.ceil(p * 168)), end], 3, '#ff7768')
  c.setLineDash([3, 4])
  line(c, [tip, end, [end[0], 90]], 1.2, '#ffdf89cf')
  c.setLineDash([])
  line(c, [[68, 90], tip], 2.2, '#ffdb79')
  dot(c, 68, 90, 3, '#fff0ae')
  for (const [x, y] of [tip, end]) {
    dot(c, x, y, 10, '#ffdc7d29')
    dot(c, x, y, 4.6, '#ffeb91')
  }
}, 8.35)
