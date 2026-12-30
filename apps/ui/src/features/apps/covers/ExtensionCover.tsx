import { box, digits, dot, line, part, pointer, shadow, shape, words } from './draw'
import { painted } from './painted'

/** A click on a new button in the browser, and a small window says how long the article is. */
export const ExtensionCover = painted((c, t) => {
  const s = t % 7,
    open = part(s, 1.4, 1.75) - part(s, 6.3, 6.6)
  shadow(c, () => box(c, 28, 16, 264, 150, 9, '#ffffff'))
  box(c, 28, 16, 264, 150, 9, '#ffffff')
  c.save()
  c.beginPath()
  c.roundRect(28, 16, 264, 150, 9)
  c.clip()
  box(c, 28, 16, 264, 24, 0, '#dfe5f2')
  for (let i = 0; i < 3; i++) dot(c, 40 + i * 9, 28, 2.8, '#b3bdd2')
  box(c, 72, 22, 168, 12, 6, '#ffffff')
  box(c, 82, 26.5, 62, 3.4, 1.7, '#b9c1d1')
  dot(c, 252, 28, 4.6, '#c5cde0')
  // The new button
  box(c, 263, 20, 16, 16, 5, open > 0.5 ? '#2f55d4' : '#ffffff')
  const ink = open > 0.5 ? '#fff' : '#2f55d4'
  c.strokeStyle = ink
  c.lineWidth = 1.4
  c.beginPath()
  c.arc(271, 28, 5, 0, Math.PI * 2)
  c.stroke()
  line(
    c,
    [
      [271, 25],
      [271, 28],
      [273, 29],
    ],
    1.2,
    ink,
  )
  // The article moves up a little while it is read
  const read = part(s, 2.4, 6)
  c.beginPath()
  c.rect(28, 40, 264, 126)
  c.clip()
  c.translate(0, -read * 26)
  box(c, 52, 54, 142, 10, 3, '#232a3a')
  box(c, 52, 69, 96, 10, 3, '#232a3a')
  box(c, 52, 88, 150, 42, 5, '#f9ce8c')
  dot(c, 101, 105, 12, '#fff0bb')
  shape(
    c,
    [
      [52, 114],
      [74, 103],
      [92, 114],
      [130, 100],
      [177, 115],
      [202, 100],
      [202, 125],
      [52, 125],
    ],
    '#9baf7f',
  )
  shape(
    c,
    [
      [52, 116],
      [78, 108],
      [108, 115],
      [155, 104],
      [202, 115],
      [202, 128],
      [52, 128],
    ],
    '#4c8981',
  )
  shape(
    c,
    [
      [52, 124],
      [85, 117],
      [123, 123],
      [169, 114],
      [202, 119],
      [202, 130],
      [52, 130],
    ],
    '#225663',
  )
  for (const x of [69, 76, 141, 155, 162]) {
    c.beginPath()
    c.ellipse(x, 115, 3, 7 + (x % 5) * 1.6, 0, 0, Math.PI * 2)
    c.fillStyle = '#225663'
    c.fill()
  }
  shape(
    c,
    [
      [104, 130],
      [120, 122],
      [116, 117],
      [128, 112],
      [121, 117],
      [128, 122],
      [119, 130],
    ],
    '#f8d49b',
  )
  words(c, 52, 138, [150, 142, 148, 118, 150, 136, 90], '#ccd2de', 9, 4)
  c.restore()
  if (open > 0) {
    c.save()
    c.translate(279, 40)
    c.scale(0.7 + open * 0.3, 0.7 + open * 0.3)
    c.globalAlpha = open
    shadow(c, () => box(c, -92, 2, 96, 70, 9, '#1c2437'), 14, 6)
    digits(c, String(Math.round(7 - read * 5)), -78, 28, 30, '#fff', 'left')
    dot(c, -22, 23, 10, '#749aff')
    line(
      c,
      [
        [-22, 17],
        [-22, 23],
        [-18, 25],
      ],
      1.8,
      '#fff',
    )
    box(c, -54, 19, 16, 5, 2.5, '#ffffffdd')
    box(c, -54, 30, 19, 4, 2, '#ffffff66')
    box(c, -80, 52, 72, 7, 3.5, '#ffffff22')
    box(c, -80, 52, 12 + read * 58, 7, 3.5, '#6f93ff')
    c.restore()
  }
  const go = part(s, 0.4, 1.2)
  pointer(
    c,
    190 + go * 80 - part(s, 2.2, 3) * 70,
    120 - go * 90 + part(s, 2.2, 3) * 74,
    part(s, 1.25, 1.35) - part(s, 1.45, 1.6),
  )
}, 3.4)
