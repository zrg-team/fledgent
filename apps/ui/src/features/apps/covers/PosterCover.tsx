import { at, box, clamp, dot, line, part, shadow, shape } from './draw'
import { painted } from './painted'

const over = (t: number, from: number, to: number) => {
  // Goes a little too far and comes back, like paper that is laid down.
  const x = clamp((t - from) / (to - from)) - 1
  return 1 + 2.3 * x ** 3 + 1.3 * x ** 2
}
/** A concert poster is laid together from a few large shapes. */
export const PosterCover = painted((c, t) => {
  const s = t % 9,
    off = part(s, 8.4, 9)
  // The wall, and light from a window
  c.save()
  c.globalAlpha = 0.09
  shape(c, [[196, 0], [262, 0], [320, 96], [320, 180], [304, 180]], '#fff') // prettier-ignore
  shape(
    c,
    [
      [60, 0],
      [120, 0],
      [228, 180],
      [168, 180],
    ],
    '#fff',
  )
  c.restore()
  at(
    c,
    160,
    6,
    () => {
      shadow(c, () => box(c, -58, 0, 116, 164, 1.5, '#f3e8d2'), 20, 12, '#00000070')
      c.save()
      c.beginPath()
      c.rect(-58, 0, 116, 164)
      c.clip()
      c.globalAlpha = 1 - off
      // Stripes of sound
      for (let i = 0; i < 7; i++) {
        const on = over(s, 1.1 + i * 0.09, 1.6 + i * 0.09)
        box(
          c,
          -58 + i * 16.6,
          166 - on * (46 + ((i * 29) % 44)),
          11,
          130,
          0,
          i % 3 === 1 ? '#e8b23a' : '#1f3d5c',
        )
      }
      dot(c, 12, 58, over(s, 0.3, 0.9) * 38, '#e2492f')
      // A trumpet, only from simple shapes
      at(
        c,
        -4,
        64,
        () => {
          line(c, [[-34, 0], [20, 0]], 5.5, '#f3e8d2') // prettier-ignore
          shape(c, [[14, -3], [40, -17], [40, 17], [14, 3]], '#f3e8d2') // prettier-ignore
          c.strokeStyle = '#f3e8d2'
          c.lineWidth = 4
          c.beginPath()
          c.roundRect(-18, 0, 28, 13, 6)
          c.stroke()
          for (let i = 0; i < 3; i++) {
            const press = Math.max(0, Math.sin(t * 5 + i * 2.1)) * 3
            box(c, -13 + i * 8, -12 + press, 3.4, 12, 1.5, '#f3e8d2')
          }
        },
        -0.5,
        over(s, 0.8, 1.4),
      )
      const word = part(s, 1.9, 2.3)
      box(c, -48, 9, 74 * word, 10, 0, '#16202b')
      box(c, -48, 22, 48 * part(s, 2.05, 2.45), 10, 0, '#16202b')
      for (let i = 0; i < 3; i++)
        box(c, 30, 9 + i * 6, 18 * part(s, 2.4 + i * 0.1, 2.7 + i * 0.1), 2.4, 0, '#16202b')
      c.restore()
      box(c, -9, -4, 18, 8, 2, '#20262d')
    },
    Math.sin(t * 0.9) * 0.012,
  )
}, 4)
