import { box, dot, line, mix, part, shadow, words, type Point } from './draw'
import { painted } from './painted'

const asked = [
  { from: [100, 57], w: 40, y: 62, color: '#ff9d5c' },
  { from: [100, 85], w: 30, y: 93, color: '#5fb8a6' },
  { from: [100, 113], w: 44, y: 124, color: '#7e93f0' },
] as const
/** What a job asks for is found in the life of the user, and moves to the right place in the CV. */
export const ResumeCover = painted((c, t) => {
  const s = t % 9,
    off = 1 - part(s, 8.3, 8.9)
  c.save()
  c.translate(76, 92)
  c.rotate(-0.05)
  c.translate(-76, -92)
  shadow(c, () => box(c, 28, 34, 88, 112, 4, '#dfe4ea'), 10, 5)
  box(c, 38, 43, 46, 6, 2, '#5c6873')
  for (let i = 0; i < 3; i++) {
    const { w, color, from } = asked[i]!,
      on = part(s, 0.5 + i * 0.5, 0.9 + i * 0.5) * off
    box(c, 36, from[1] - 3.2, (w + 24) * on, 9.4, 2.5, color + '66')
    words(c, 39, from[1], [w + 18], '#7b8792', 9, 3.4)
    words(c, 39, from[1] + 10, [64, 50], '#b6bfc8', 6.4, 2.8)
  }
  c.restore()
  // Matching highlights stay connected once the line has landed.
  for (const [i, item] of asked.entries()) {
    const done = part(s, 3.15 + i * 0.55, 3.4 + i * 0.55) * off
    if (!done) continue
    c.globalAlpha = done
    const y = item.from[1] - 1
    line(
      c,
      [
        [103, y],
        [125, y],
        [143, item.y],
        [165, item.y],
      ],
      1.8,
      item.color,
    )
    dot(c, 103, y, 3.6, item.color)
    c.globalAlpha = 1
  }
  // The CV
  shadow(c, () => box(c, 162, 10, 114, 160, 3, '#fffdf8'), 18, 8, '#00000066')
  box(c, 162, 10, 5, 160, 0, '#22384a')
  dot(c, 252, 32, 11, '#e9c7a6')
  c.save()
  c.beginPath()
  c.arc(252, 32, 11, 0, Math.PI * 2)
  c.clip()
  dot(c, 252, 47, 11, '#2f6d78')
  dot(c, 252, 29.5, 5.4, '#c98a63')
  c.restore()
  box(c, 176, 23, 54, 8, 2, '#22384a')
  box(c, 176, 35, 36, 4, 2, '#8c98a3')
  for (let i = 0; i < 3; i++) {
    const { from, w, y, color } = asked[i]!,
      go = part(s, 2.3 + i * 0.55, 3.2 + i * 0.55) * off
    box(c, 176, y - 9, 26, 4, 1.5, '#22384a')
    words(c, 176, y + 9, [86, 74], '#d5dadf', 6.4, 2.8)
    // The gap that waits for it
    if (go < 1) box(c, 176, y - 1.5, w + 26, 7, 2.5, '#eceff2')
    if (go <= 0) continue
    const start: Point = [from[0] - 40, from[1]],
      x = mix(start[0], 176, go),
      py = mix(start[1], y - 2, go) - Math.sin(go * Math.PI) * 14
    if (go < 1) line(c, Array.from({ length: 12 }, (_, k) => [mix(start[0], x, k / 11) + 20, mix(start[1], mix(start[1], y - 2, go), k / 11) - Math.sin((k / 11) * go * Math.PI) * 14 + 4] as const), 1, color + '99') // prettier-ignore
    box(c, x, py, w + 26, 8, 3, color + (go < 1 ? 'ff' : '55'))
    box(c, x + 4, py + 2.5, w + 14, 3, 1.5, go < 1 ? '#ffffff' : '#22384a')
  }
  const stamp = part(s, 4.5, 5)
  c.globalAlpha = stamp * off
  dot(c, 276, 160, 11 + Math.sin(stamp * Math.PI) * 2, '#2f9e6b')
  line(c, [[271, 160.4], [274.6, 164], [281, 156.6]], 2.4, '#fff') // prettier-ignore
  c.globalAlpha = 1
}, 4.8)
