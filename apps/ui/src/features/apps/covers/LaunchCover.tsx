import { at, box, clamp, dot, line, part, shadow } from './draw'
import { painted } from './painted'

/** A film for a new product: a record, the turntable, then its sign. Every cut is on the beat. */
export const LaunchCover = painted((c, t) => {
  const s = t % 8
  c.save()
  c.beginPath()
  c.roundRect(20, 12, 280, 131, 6)
  c.clip()
  const second = part(s, 2.2, 2.45),
    third = part(s, 5.4, 5.65)
  // Close-up of the record, then a pull-back to the whole turntable.
  const pull = part(s, 0.3, 2.4),
    zoom = part(s, 4.4, 5.6)
  box(c, 20, 12, 280, 131, 0, '#e6503f')
  for (let i = 0; i < 7; i++) {
    const r = 54 + ((i * 23 + t * 32) % 161)
    c.strokeStyle = '#ffcca04a'
    c.lineWidth = 1.3
    c.beginPath()
    c.arc(160, 78, r, 0, Math.PI * 2)
    c.stroke()
  }
  at(
    c,
    160 + (1 - pull) * 44 + zoom * 32,
    77,
    () => {
      shadow(c, () => box(c, -87, -49, 174, 104, 9, '#8b3632'), 17, 9)
      box(c, -87, -51, 174, 102, 9, '#f8ebcd')
      box(c, -82, -46, 164, 92, 6, '#edcf9e')
      dot(c, -18, 0, 45, '#9f735d')
      dot(c, -18, -1, 44, '#171627')
      for (let i = 0; i < 7; i++) {
        c.beginPath()
        c.arc(-18, -1, 17 + 3.9 * i, 0, Math.PI * 2)
        c.strokeStyle = '#45445b'
        c.lineWidth = 0.65
        c.stroke()
      }
      for (const angle of [-1.2, Math.PI - 1.2]) {
        c.fillStyle = '#c2dcff26'
        c.beginPath()
        c.moveTo(-18, -1)
        c.arc(-18, -1, 43, angle, angle + 0.53)
        c.fill()
      }
      at(
        c,
        -18,
        -1,
        () => {
          dot(c, 0, 0, 15, '#ff5a36')
          box(c, -7, -10, 14, 4, 2, '#fff4cf')
          dot(c, 0, 0, 3, '#171627')
          dot(c, 0, 0, 1.7, '#fff')
        },
        t * 3,
      )
      box(c, 33, -41, 43, 82, 6, '#26253a')
      dot(c, 54, -26, 10, '#131224')
      dot(c, 54, -26, 7, '#79849c')
      const swing = second - third
      at(
        c,
        54,
        -26,
        () => {
          line(
            c,
            [
              [1, 1],
              [1, 38],
              [-7, 51],
            ],
            5,
            '#141628',
          )
          line(
            c,
            [
              [0, 0],
              [0, 38],
              [-8, 51],
            ],
            3,
            '#e7e6de',
          )
          box(c, -13, 47, 10, 14, 2, '#fd5d36')
        },
        swing * 0.51,
      )
      for (let i = 0; i < 5; i++)
        box(c, 66, -26 + i * 6, 5, 3, 1, i < 3 + Math.sin(t * 8) * 2 ? '#5beaca' : '#465168')
      dot(c, -71, -34, 5, '#f35339')
      dot(c, -71, 34, 6, '#27233a')
    },
    -0.24 + pull * 0.13 + zoom * 0.32,
    2.45 - 1.45 * pull + zoom * 0.7,
  )
  if (third > 0) {
    dot(c, 160, 78, third * 190, '#16181d')
    const on = part(s, 5.75, 6.15)
    at(
      c,
      160,
      70,
      () => {
        box(c, -21, -21, 42, 42, 12, '#ff5a36')
        dot(c, 0, 0, 9, '#fff')
        box(c, -9, -9, 9, 9, 0, '#fff')
      },
      (1 - on) * -1.2,
      on,
    )
    c.globalAlpha = part(s, 6.2, 6.5)
    for (let i = 0; i < 17; i++) {
      const h = 3 + Math.sin(i * 0.6 + t * 3) ** 2 * 11
      box(c, 119 + 5 * i, 111 - h / 2, 3, h, 1.5, '#f4efe4')
    }
    c.globalAlpha = 1
    const burst = clamp((s - 5.8) / 0.7)
    if (burst < 1) for (let i = 0; i < 12; i++) at(c, 160, 70, () => box(c, 26 + burst * 26, -1.2, 10 * (1 - burst), 2.4, 1.2, '#ffd9cc'), (i / 12) * Math.PI * 2) // prettier-ignore
  }
  c.restore()
  // The beats and where the film is
  for (let i = 0; i < 40; i++) {
    const beat = i % 5 === 0,
      h = beat ? 13 : 4 + ((i * 37) % 6)
    box(
      c,
      22 + i * 7,
      161 - h / 2,
      3.4,
      h,
      1.7,
      i / 40 < s / 8 ? '#ff8a6b' : beat ? '#ffffff66' : '#ffffff33',
    )
  }
  line(c, [[21 + (s / 8) * 279, 150], [21 + (s / 8) * 279, 172]], 1.6, '#fff') // prettier-ignore
}, 3.75)
