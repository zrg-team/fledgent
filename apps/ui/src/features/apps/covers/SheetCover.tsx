import { box, clamp, digits, line, part, pointer, shadow } from './draw'
import { painted } from './painted'

const months = [0, 1, 2, 3, 4, 5]
/** Somebody changes one price, and every number behind it follows. */
export const SheetCover = painted((c, t) => {
  const s = t % 7
  const typed = s < 1.7 ? 4 : 5,
    done = (i: number) => part(s, 2 + i * 0.22, 2.35 + i * 0.22)
  const value = (i: number) => {
    const sold = 210 + i * 46
    return Math.round((4 + done(i)) * sold)
  }
  const back = part(s, 6.6, 7)
  shadow(c, () => box(c, 26, 14, 268, 152, 8, '#fbfcfa'))
  c.save()
  c.beginPath()
  c.roundRect(26, 14, 268, 152, 8)
  c.clip()
  box(c, 26, 14, 268, 17, 0, '#1f7a4d')
  box(c, 34, 20, 54, 5, 2.5, '#ffffffcc')
  for (let i = 0; i < 8; i++) line(c, [[26, 47 + i * 16], [294, 47 + i * 16]], 0.6, '#d9e0da') // prettier-ignore
  for (const x of [94, 144]) line(c, [[x, 31], [x, 166]], 0.6, '#d9e0da') // prettier-ignore
  box(c, 34, 37, 40, 4, 2, '#8a958d')
  // The input
  box(c, 95, 32, 49, 15, 0, '#e5effd')
  digits(c, `${typed}.00`, 138, 40, 9.5, '#1d5fd0', 'right')
  if (s > 0.9 && s < 2) {
    c.strokeStyle = '#1d5fd0'
    c.lineWidth = 1.6
    c.strokeRect(95, 32, 48.5, 14.5)
  }
  for (const i of months) {
    const y = 55 + i * 16,
      glow = done(i) * (1 - part(s, 2.5 + i * 0.22, 3.6 + i * 0.22))
    if (glow > 0) box(c, 94.5, y - 7.6, 49, 15.2, 0, `rgba(47,170,106,${glow * 0.4})`)
    box(c, 34, y - 2, 26 + ((i * 7) % 15), 4, 2, '#c3cbc5')
    digits(c, value(i).toLocaleString('en'), 138, y, 8.5, '#26332b', 'right')
  }
  const sum = months.reduce((n, i) => n + value(i), 0)
  box(c, 26, 143.5, 118, 23, 0, '#e3f3e9')
  box(c, 34, 153, 30, 4.5, 2, '#1f7a4d')
  digits(c, sum.toLocaleString('en'), 138, 155.5, 10.5, '#14603a', 'right')
  // Formula bar and chart
  box(c, 154, 36, 130, 15, 4, '#e7ede8')
  digits(c, '= Σ', 162, 43.5, 10, '#27734c', 'left')
  digits(c, sum.toLocaleString('en'), 276, 43.5, 10, '#27734c', 'right')
  // The chart
  for (const i of months) {
    const h = clamp(value(i) / 2250) * 92
    box(c, 164 + i * 20, 150 - h, 13, h, 2.5, i === 5 ? '#f2a33c' : '#3aa874')
  }
  line(c, [[158, 150], [284, 150]], 1, '#9aa69e') // prettier-ignore
  c.restore()
  const go = part(s, 0.2, 0.9) - part(s, 3.4, 4.4) * 0.9
  pointer(c, 196 - go * 95, 104 - go * 62, part(s, 0.9, 1) - part(s, 1.05, 1.2))
  if (back) box(c, 26, 14, 268, 152, 8, `rgba(251,252,250,${back * 0.5})`)
}, 3.32)
