import { box, clamp, digits, dot, line, mix, part, shadow, words } from './draw'
import { painted } from './painted'

const before = [46, 71, 58],
  after = [98, 100, 95]
const tint = (n: number) => (n < 50 ? '#f0604d' : n < 90 ? '#f2a93b' : '#38b86c')
/** A page is measured, repaired and measured again. */
export const AuditCover = painted((c, t) => {
  const s = t % 9,
    scan = (s * 0.7) % 1.4,
    fixed = part(s, 4, 5.4)
  shadow(c, () => box(c, 30, 16, 150, 150, 8, '#f8fafb'))
  c.save()
  c.beginPath()
  c.roundRect(30, 16, 150, 150, 8)
  c.clip()
  box(c, 30, 16, 150, 13, 0, '#dbe3e6')
  for (let i = 0; i < 3; i++) dot(c, 39 + i * 7, 22.5, 2.1, '#aab7bc')
  box(c, 42, 40, 80, 8, 2.5, fixed > 0.5 ? '#1e2c31' : '#c4ced1')
  box(c, 42, 53, 56, 8, 2.5, fixed > 0.5 ? '#1e2c31' : '#c4ced1')
  box(c, 42, 72, mix(126, 60, fixed), 40, 4, '#8fd0c3')
  c.save()
  c.beginPath()
  c.roundRect(42, 72, mix(126, 60, fixed), 40, 4)
  c.clip()
  dot(c, 53, 107, 23, '#368c83')
  dot(c, 89, 102, 20, '#225565')
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI * 2) / 9
    dot(c, 73 + Math.cos(a) * 10, 91 + Math.sin(a) * 10, 5, '#fff1cb')
  }
  dot(c, 73, 91, 6, '#f8914b')
  c.restore()
  c.globalAlpha = fixed
  words(c, 112, 76, [56, 50, 54, 36], '#9fb0b5', 9, 4)
  c.globalAlpha = 1
  const spread = mix(3, 0, fixed)
  for (let i = 0; i < 3; i++) box(c, 42 + i * 44 - spread * i, 124 + spread * i, 38, 26, 4, '#e4ebed')
  for (let i = 0; i < 3; i++) {
    const x = 48 + i * (44 - spread),
      y = 130 + i * spread
    box(c, x, y, 12, 3, 1.5, '#92a9b1')
    words(c, x, y + 6, [26, 20], '#bbcad0', 5, 2.5)
  }
  if (scan < 1 && (s < 3.6 || s > 5.4)) {
    const y = 29 + scan * 137
    const g = c.createLinearGradient(0, y - 26, 0, y)
    g.addColorStop(0, '#29b6a000')
    g.addColorStop(1, '#29b6a055')
    c.fillStyle = g
    c.fillRect(30, y - 26, 150, 26)
    line(c, [[30, y], [180, y]], 1.4, '#29b6a0') // prettier-ignore
  }
  // What was found
  c.globalAlpha = part(s, 1.2, 1.5) * (1 - fixed)
  for (const [x, y, n] of [
    [128, 50, 1],
    [172, 92, 2],
    [134, 134, 3],
  ] as const) {
    dot(c, x, y, 7, '#f0604d')
    digits(c, String(n), x, y + 0.6, 8.5, '#fff')
  }
  c.restore()
  for (let i = 0; i < 3; i++) {
    const y = 40 + i * 50,
      first = part(s, 0.5 + i * 0.4, 1.6 + i * 0.4),
      value = Math.round(
        before[i]! * first + (after[i]! - before[i]!) * part(s, 5.4 + i * 0.3, 6.6 + i * 0.3),
      )
    c.lineWidth = 6
    c.lineCap = 'round'
    c.strokeStyle = '#ffffff1f'
    c.beginPath()
    c.arc(218, y, 18, 0, Math.PI * 2)
    c.stroke()
    c.strokeStyle = tint(value)
    c.beginPath()
    c.arc(218, y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(value / 100, 0.001))
    c.stroke()
    digits(c, String(value), 218, y + 0.6, 13, '#fff')
    words(c, 248, y - 6, [44, 30], '#ffffff66', 9, 4)
  }
}, 7.24)
