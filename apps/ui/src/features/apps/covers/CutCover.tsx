import { box, chance, dot, line, mix, part, shadow, shape, digits } from './draw'
import { painted } from './painted'

/** Spoken parts and the silence between them. */
const pieces = [
  { wide: 46, quiet: false }, { wide: 26, quiet: true }, { wide: 58, quiet: false }, { wide: 34, quiet: true },
  { wide: 40, quiet: false }, { wide: 22, quiet: true }, { wide: 54, quiet: false },
] // prettier-ignore
const loud = (n: number) =>
  4 + Math.abs(Math.sin(n * 0.83) * Math.sin(n * 0.31 + 1)) * 15 + chance(n) * 5

/** A long recording loses its silence, and gets words below the picture. */
export const CutCover = painted((c, t) => {
  const s = t % 8,
    found = part(s, 0.8, 1.3),
    cut = part(s, 2, 3.2),
    back = part(s, 7.4, 8)
  shadow(c, () => box(c, 82, 12, 156, 88, 7, '#233044'))
  c.save()
  c.beginPath()
  c.roundRect(82, 12, 156, 88, 7)
  c.clip()
  box(c, 82, 12, 156, 88, 0, '#e9b98a')
  box(c, 98, 24, 30, 40, 3, '#f6dcb8')
  dot(c, 114, 36, 7, '#f79158')
  shape(
    c,
    [
      [100, 60],
      [100, 53],
      [109, 42],
      [116, 52],
      [121, 47],
      [126, 51],
      [126, 60],
    ],
    '#458982',
  )
  box(c, 196, 34, 28, 5, 1, '#a9744a')
  box(c, 201, 22, 5, 12, 1, '#c8553d')
  box(c, 207, 25, 4, 9, 1, '#3f7f86')
  box(c, 216, 27, 6, 7, 2, '#f0ddc1')
  for (const side of [-1, 1]) {
    const x = 219 + side * 3
    c.fillStyle = '#387968'
    c.beginPath()
    c.ellipse(x, 23, 2.4, 6, side * 0.65, 0, Math.PI * 2)
    c.fill()
  }
  dot(c, 94, 23, 3.2, '#f45537')
  // Somebody who talks into a microphone
  const talk = Math.abs(Math.sin(t * 7)) * (Math.sin(t * 1.7) > -0.5 ? 1 : 0.1)
  shape(c, [[122, 100], [128, 80], [146, 73], [174, 73], [192, 80], [198, 100]], '#2f6d78') // prettier-ignore
  box(c, 152, 62, 16, 15, 5, '#c98a63')
  dot(c, 160, 52, 17, '#dda27a')
  c.fillStyle = '#3b2a26'
  c.beginPath()
  c.arc(160, 48, 18, Math.PI, 0)
  c.bezierCurveTo(172, 40, 150, 46, 142, 50)
  c.fill()
  c.lineWidth = 2.7
  c.strokeStyle = '#203049'
  c.beginPath()
  c.arc(160, 49, 20, Math.PI, Math.PI * 2)
  c.stroke()
  for (const x of [140, 180]) {
    box(c, x - 3.5, 45, 7, 14, 3, '#273247')
    box(c, x - 1.6, 47, 3.2, 10, 1.6, '#536278')
  }
  c.lineWidth = 1.2
  for (const x of [154, 167]) {
    c.beginPath()
    c.arc(x, 53, 5.3, 0, Math.PI * 2)
    c.stroke()
  }
  line(
    c,
    [
      [159, 53],
      [162, 53],
    ],
    1.4,
    '#273247',
  )
  dot(c, 154, 53, 1.5, '#3b2a26')
  dot(c, 167, 53, 1.5, '#3b2a26')
  c.fillStyle = '#8c3f35'
  c.beginPath()
  c.ellipse(160.5, 61, 4, 0.8 + talk * 2.6, 0, 0, Math.PI * 2)
  c.fill()
  line(c, [[206, 100], [184, 80]], 2.4, '#20242c') // prettier-ignore
  box(c, 176, 69, 10, 15, 5, '#20242c')
  for (let i = 0; i < 3; i++) box(c, 178, 72 + i * 2, 6, 0.9, 0.4, '#9db2c0')
  if (cut > 0.9) {
    box(c, 114, 84, 92, 11, 5.5, '#10151ccc')
    const at = Math.floor(t * 3) % 4
    ;[22, 16, 26, 12].forEach((w, i, all) => box(c, 119 + all.slice(0, i).reduce((n, x) => n + x + 3.5, 0), 87.8, w, 3.6, 1.8, i === at ? '#ffd76a' : '#ffffffd0')) // prettier-ignore
  }
  c.restore()
  // The track
  box(c, 14, 112, 292, 42, 7, '#0d141d')
  let x = 20,
    n = 0
  for (const p of pieces) {
    const wide = p.quiet ? mix(p.wide, 0, cut * (1 - back)) : p.wide
    if (wide > 0.8) {
      box(
        c,
        x + 0.6,
        116,
        wide - 1.2,
        34,
        4,
        p.quiet ? `rgba(240,96,77,${0.12 + found * 0.32})` : '#1f3a4d',
      )
      for (let i = 0; i < Math.floor(p.wide / 3); i++) {
        if (i * 3 + 3 > wide) break
        const h = p.quiet ? 1.6 : loud(n + i)
        box(c, x + 3 + i * 3, 133 - h / 2, 1.7, h, 0.85, p.quiet ? '#f0806f' : '#6fd3e6')
      }
      if (p.quiet && found > 0.5 && cut < 0.3) for (const edge of [x + 0.6, x + wide - 0.6]) line(c, [[edge, 113], [edge, 153]], 1.2, '#ff8c7a') // prettier-ignore
    }
    x += wide
    n += 40
  }
  const head = 20 + ((s * 38) % Math.max(40, x - 24))
  line(c, [[head, 109], [head, 156]], 1.5, '#fff') // prettier-ignore
  dot(c, head, 109, 2.6, '#fff')
  const time = Math.round(mix(760, 495, cut * (1 - back)))
  digits(
    c,
    `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`,
    304,
    165,
    10,
    cut > 0.5 ? '#7fe0b0' : '#d4dbe4',
    'right',
  )
}, 1.75)
