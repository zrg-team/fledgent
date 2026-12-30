import { box, clamp, dot, line, part, shape, type Point } from './draw'
import { painted } from './painted'

const rows = [0, 1, 2, 3, 4, 5, 6]
/** A book is read aloud: the voice follows the lines and fills the room. */
export const ReadCover = painted((c, t) => {
  const s = t % 10
  // Rings of sound over the book
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.32 + i / 4) % 1
    c.strokeStyle = `rgba(255,209,140,${(1 - p) * 0.5})`
    c.lineWidth = 1.6
    c.beginPath()
    c.arc(160, 98, 26 + p * 92, Math.PI * 1.16, Math.PI * 1.84)
    c.stroke()
  }
  const glow = c.createRadialGradient(160, 92, 6, 160, 92, 120)
  glow.addColorStop(0, '#ffcf8a55')
  glow.addColorStop(1, '#ffcf8a00')
  c.fillStyle = glow
  c.fillRect(0, 0, 320, 180)
  // The voice stands up between the pages
  for (let i = 0; i < 29; i++) {
    const far = Math.abs(i - 14) / 14,
      h =
        (0.35 + Math.abs(Math.sin(t * 5.2 + i * 0.9) * Math.sin(t * 3.1 - i * 0.5))) *
        34 *
        (1 - far * far * 0.85)
    box(
      c,
      101 + i * 4.1,
      62 - h / 2,
      2.4,
      h,
      1.2,
      `rgba(255,${226 - far * 50},${170 - far * 60},${1 - far * 0.4})`,
    )
  }
  // The book, open towards us
  const left: Point[] = [[160, 100], [128, 90], [78, 94], [48, 101], [40, 160], [74, 152], [126, 150], [160, 161]] // prettier-ignore
  const right = left.map(([x, y]) => [320 - x, y] as const)
  c.save()
  c.translate(0, 2)
  shape(
    c,
    [
      [34, 160],
      [44, 101],
      [276, 101],
      [286, 160],
      [160, 171],
    ],
    '#7c2f3a',
  )
  c.restore()
  for (const page of [left, right]) {
    shape(
      c,
      page.map(([x, y]) => [x, y + 4]),
      '#bd9b70',
    )
    shape(
      c,
      page.map(([x, y]) => [x, y + 2]),
      '#e8d4aa',
    )
  }
  shape(c, left, '#f8efdc')
  shape(c, right, '#fff8e9')
  shape(
    c,
    [
      [160, 100],
      [147, 95.8],
      [146, 155],
      [160, 161],
    ],
    '#d9c9a7',
  )
  shape(
    c,
    [
      [160, 100],
      [168, 97.2],
      [169, 158],
      [160, 161],
    ],
    '#eee1c6',
  )
  // A page that turns once in each round
  const at = clamp((s % 5) / 4.4) * rows.length,
    second = s >= 5
  const text = (side: -1 | 1, live: boolean, done: boolean) => {
    for (const i of rows) {
      const y = 106 + i * 6.7,
        lean = i * 0.9,
        x = side < 0 ? 58 - lean : 176,
        wide = (side < 0 ? 78 : 80) + lean - (i === 6 ? 36 : (i * 11) % 9)
      const curve: Point[] = [0, 0.33, 0.66, 1].map((p) => [x + wide * p, y - (side < 0 ? 2.5 * p - 4 * p * p : -1.5 + 4.6 * p - 3 * p * p) - 1]) // prettier-ignore
      line(c, curve, 2.3, '#cdbf9f')
      const part = done ? 1 : live ? clamp(at - i) : 0
      if (part <= 0) continue
      c.save()
      c.beginPath()
      c.rect(x - 2, 90, wide * part + 2, 80)
      c.clip()
      line(c, curve, 2.6, live && at - i < 1 ? '#e8792b' : '#8a7a5c')
      c.restore()
    }
  }
  text(-1, !second, second)
  text(1, second, false)
  shape(
    c,
    [
      [239, 95],
      [251, 97],
      [253, 121],
      [247, 116],
      [241, 120],
    ],
    '#d75641',
  )
  const flip = part(s, 9.4, 10)
  if (flip) {
    const x = 160 + Math.cos(flip * Math.PI) * 118,
      lift = Math.sin(flip * Math.PI) * 30
    shape(c, [[160, 100], [x, 98 - lift], [x + (x - 160) * 0.06, 158 - lift], [160, 161]], flip > 0.5 ? '#f3e7cd' : '#fffaf0') // prettier-ignore
  }
  for (let i = 0; i < 14; i++) dot(c, (i * 71 + 23) % 320, (i * 37 + 9) % 74, 0.8, `rgba(255,240,205,${0.3 + Math.sin(t + i * 2) * 0.25})`) // prettier-ignore
}, 3)
