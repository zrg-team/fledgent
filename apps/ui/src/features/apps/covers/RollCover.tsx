import { box, clamp, dot, line, shadow } from './draw'
import { painted } from './painted'

const row = 7.6,
  rows = 15,
  long = 32
/** start, row from below, length, voice: melody, chords, bass */
const notes: [number, number, number, 0 | 1 | 2][] = [
  [0, 11, 2, 0], [2, 12, 1, 0], [3, 13, 3, 0], [6, 11, 2, 0], [8, 10, 3, 0], [11, 8, 1, 0], [12, 9, 4, 0],
  [16, 11, 2, 0], [18, 12, 1, 0], [19, 14, 3, 0], [22, 13, 2, 0], [24, 12, 3, 0], [27, 10, 1, 0], [28, 11, 4, 0],
  [0, 4, 8, 1], [0, 6, 8, 1], [8, 3, 8, 1], [8, 5, 8, 1], [16, 4, 8, 1], [16, 7, 8, 1], [24, 3, 8, 1], [24, 6, 8, 1],
  [0, 1, 3, 2], [4, 1, 2, 2], [8, 0, 3, 2], [12, 0, 2, 2], [16, 2, 3, 2], [20, 2, 2, 2], [24, 0, 3, 2], [28, 1, 2, 2],
] // prettier-ignore
const colors = ['#ffb454', '#6c8cff', '#3fd0a8']
const black = (r: number) => [1, 3, 6, 8, 10].includes(r % 12)

/** Notes run past a line and light up the keys that play them. */
export const RollCover = painted((c, t) => {
  const beat = (t * 3.1) % long,
    head = 116,
    step = 13
  c.save()
  c.beginPath()
  c.roundRect(20, 14, 280, rows * row, 8)
  c.clip()
  box(c, 20, 14, 280, rows * row, 0, '#171b2b')
  for (let r = 0; r < rows; r++)
    if (black(r)) box(c, 20, 14 + (rows - 1 - r) * row, 280, row, 0, '#121522')
  for (let i = -8; i < 22; i++) {
    const x = head + (i - (beat % 1)) * step,
      on = Math.floor(beat) + i
    line(c, [[x, 14], [x, 14 + rows * row]], 0.6, on % 4 === 0 ? '#ffffff2b' : '#ffffff10') // prettier-ignore
  }
  const playing = new Map<number, string>()
  for (const turn of [-long, 0, long])
    for (const [from, r, wide, voice] of notes) {
      const x = head + (from + turn - beat) * step,
        w = wide * step - 1.6,
        y = 14 + (rows - 1 - r) * row
      if (x > 300 || x + w < 20) continue
      const live = x <= head && x + w >= head
      if (live) playing.set(r, colors[voice]!)
      c.globalAlpha = live ? 1 : x + w < head ? 0.4 : 0.85
      box(c, x, y + 0.9, w, row - 1.8, 2.4, colors[voice]!)
      if (live) box(c, x, y + 0.9, w, row - 1.8, 2.4, '#ffffff55')
      c.globalAlpha = 1
    }
  box(c, 20, 14, 32, rows * row, 0, '#0f1123')
  for (let r = 0; r < rows; r++) {
    const y = 14 + (rows - 1 - r) * row
    box(
      c,
      20,
      y + 0.4,
      black(r) ? 20 : 32,
      row - 0.8,
      1.5,
      playing.get(r) ?? (black(r) ? '#262b3d' : '#eef0f6'),
    )
  }
  box(c, head - 4, 14, 8, 4, 1.5, '#fff')
  line(c, [[head, 14], [head, 14 + rows * row]], 1.5, '#ffffff') // prettier-ignore
  for (const [r, color] of playing) dot(c, head, 14 + (rows - 0.5 - r) * row, 5 + Math.sin(t * 12) * 0.8, color + '77') // prettier-ignore
  c.restore()
  // How loud it is, and where in the song
  shadow(c, () => box(c, 20, 136, 280, 30, 8, '#1d2236'), 8, 3)
  for (let i = 0; i < 46; i++) {
    const p = i / 46,
      h = 5 + Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37)) * 15,
      jump = clamp(1 - Math.abs(p - beat / long) * 18) * 3
    box(
      c,
      30 + i * 5.7,
      151 - (h + jump) / 2,
      3,
      h + jump,
      1.5,
      p < beat / long ? '#ffb454' : '#ffffff3a',
    )
  }
}, 4.6)
