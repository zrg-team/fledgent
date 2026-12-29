import { box, digits, dot, part, pointer, shadow, words } from './draw'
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
  box(c, 266.5, 23.5, 9, 9, 3, open > 0.5 ? '#ffffff' : '#2f55d4')
  // The article moves up a little while it is read
  const read = part(s, 2.4, 6)
  c.translate(0, -read * 26)
  box(c, 52, 54, 142, 10, 3, '#232a3a')
  box(c, 52, 69, 96, 10, 3, '#232a3a')
  box(c, 52, 88, 150, 42, 5, '#ffd58f')
  dot(c, 80, 106, 9, '#fff3cf')
  c.fillStyle = '#e58b52'
  c.beginPath()
  c.moveTo(52, 130)
  c.lineTo(96, 106)
  c.lineTo(128, 122)
  c.lineTo(162, 100)
  c.lineTo(202, 126)
  c.lineTo(202, 130)
  c.fill()
  words(c, 52, 138, [150, 142, 148, 118, 150, 136, 90], '#ccd2de', 9, 4)
  c.restore()
  if (open > 0) {
    c.save()
    c.translate(279, 40)
    c.scale(0.7 + open * 0.3, 0.7 + open * 0.3)
    c.globalAlpha = open
    shadow(c, () => box(c, -92, 2, 96, 70, 9, '#1c2437'), 14, 6)
    digits(c, String(Math.round(7 - read * 5)), -78, 28, 30, '#fff', 'left')
    box(c, -54, 19, 30, 6, 3, '#ffffffdd')
    box(c, -54, 30, 44, 4, 2, '#ffffff66')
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
