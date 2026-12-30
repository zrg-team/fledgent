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
    12,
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
      dot(c, 0, 77, over(s, 0.3, 0.9) * 42, '#e2492f')
      // A trumpet, only from simple shapes
      at(
        c,
        -3,
        79,
        () => {
          line(c, [[-34, 0], [20, 0]], 5.5, '#f3e8d2') // prettier-ignore
          shape(c, [[14, -3], [36, -14], [36, 14], [14, 3]], '#f3e8d2') // prettier-ignore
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
      // Hand-lettered title cut from the same ink as the piano keys.
      c.scale(part(s, 1.9, 2.3), 1)
      c.fillStyle = '#162c44'
      c.fill(new Path2D('M-49 8h20v18q0 9-10 9t-10-9v-3h7v3q0 3 3 3t3-3V14h-13z'))
      c.fill(new Path2D('M-27 35l7-27h10l7 27h-8l-1-5h-7l-1 5zM-18 24h5l-2-10z'), 'evenodd')
      for (const x of [-1, 24]) {
        c.save()
        c.translate(x, 8)
        c.fill(new Path2D('M0 0h23v6L10 21h13v6H0v-6L13 6H0z'))
        c.restore()
      }
      c.restore()
      box(c, -9, -4, 18, 8, 2, '#20262d')
    },
    Math.sin(t * 0.9) * 0.012,
    0.95,
  )
}, 4)
