import { box, digits, dot, part, shadow } from './draw'
import { painted } from './painted'

const times = [8, 4]
/** A timer for a workout that somebody can start with a thumb. */
export const ToolCover = painted((c, t) => {
  const s = t % 12,
    work = s < times[0]!,
    long = work ? times[0]! : times[1]!,
    gone = (work ? s : s - times[0]!) / long
  const seconds = Math.ceil((1 - gone) * (work ? 40 : 20)),
    color = work ? '#ff6b3d' : '#39c6a3'
  const round = Math.floor(t / 12) % 8
  // The phone on the right, the page behind it
  shadow(c, () => box(c, 28, 22, 220, 138, 9, '#fff7ef'))
  box(c, 28, 22, 220, 138, 9, work ? '#fff1e8' : '#e6f8f2')
  box(c, 42, 35, 24, 20, 6, color)
  if (work) {
    box(c, 46, 44, 16, 2, 1, '#fff')
    for (const x of [47, 58]) box(c, x, 40, 3, 10, 1.5, '#fff')
  } else for (const x of [50, 56]) box(c, x, 40, 3, 10, 1, '#fff')
  digits(c, `${round + 1} / 8`, 75, 45, 14, '#2b2320', 'left')
  for (let i = 0; i < 8; i++)
    box(c, 42 + i * 13.4, 140, 10, 6, 3, i < round ? '#2b2320' : i === round ? color : '#2b232022')
  digits(c, `0:${String(seconds).padStart(2, '0')}`, 42, 98, 50, '#2b2320', 'left')
  shadow(c, () => box(c, 200, 10, 86, 164, 14, '#211a18'), 18, 8, '#00000077')
  box(c, 204, 14, 78, 156, 11, '#332724')
  const cx = 243,
    cy = 78
  c.lineWidth = 7
  c.lineCap = 'round'
  c.strokeStyle = '#ffffff1c'
  c.beginPath()
  c.arc(cx, cy, 28, 0, Math.PI * 2)
  c.stroke()
  c.strokeStyle = color
  c.beginPath()
  c.arc(cx, cy, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, 1 - gone))
  c.stroke()
  digits(c, String(seconds), cx, cy + 1, 24, '#fff')
  box(c, 226, 26, 34, 5, 2.5, '#ffffffaa')
  // A figure that moves with the clock
  const beat = Math.abs(Math.sin(t * (work ? 5 : 1.6))) * (work ? 1 : 0.25)
  dot(c, cx, 125 - beat * 5, 4, '#fff')
  c.strokeStyle = '#fff'
  c.lineWidth = 3
  c.lineJoin = 'round'
  c.beginPath()
  c.moveTo(cx - 9, 128 - beat * 14)
  c.lineTo(cx, 133 - beat * 5)
  c.lineTo(cx + 9, 128 - beat * 14)
  c.moveTo(cx, 133 - beat * 5)
  c.lineTo(cx, 142 - beat * 4)
  c.moveTo(cx - 6 - beat * 2, 152)
  c.lineTo(cx, 142 - beat * 4)
  c.lineTo(cx + 6 + beat * 2, 152)
  c.stroke()
  box(c, 219, 158, 48, 5, 2.5, part(s, 0, 0.3) < 1 ? color : '#ffffff2e')
}, 27.3)
