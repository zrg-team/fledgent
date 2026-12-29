import { box, digits, dot, line, mix, part, shadow, words } from './draw'
import { painted } from './painted'

/** A lesson: the Moon pulls the sea while it goes round, then a question is answered. */
export const LessonCover = painted((c, t) => {
  const s = t % 8,
    turn = t * 0.8
  shadow(c, () => box(c, 34, 14, 252, 152, 9, '#fdfaf2'))
  c.save()
  c.beginPath()
  c.roundRect(34, 14, 126, 152, [9, 0, 0, 9])
  c.clip()
  box(c, 34, 14, 126, 152, 0, '#12344a')
  for (let i = 0; i < 26; i++)
    dot(c, 36 + ((i * 47) % 122), 16 + ((i * 83) % 148), i % 5 ? 0.5 : 0.9, '#ffffff88')
  c.save()
  c.translate(97, 90)
  c.rotate(turn)
  c.fillStyle = '#4fb3d9'
  c.beginPath()
  c.ellipse(0, 0, 34, 25, 0, 0, Math.PI * 2)
  c.fill()
  c.restore()
  dot(c, 97, 90, 21, '#7cbf6b')
  dot(c, 91, 84, 8, '#a5d68c')
  c.strokeStyle = '#ffffff30'
  c.lineWidth = 0.8
  c.setLineDash([2, 3])
  c.beginPath()
  c.arc(97, 90, 52, 0, Math.PI * 2)
  c.stroke()
  c.setLineDash([])
  dot(c, 97 + Math.cos(turn) * 52, 90 + Math.sin(turn) * 52, 6.5, '#f5ecd0')
  c.restore()
  // The lessons that are done
  for (let i = 0; i < 5; i++)
    box(c, 174 + i * 20, 25, 16, 4, 2, i < 2 || (i === 2 && s > 5) ? '#e8883a' : '#e6dfcf')
  words(c, 174, 40, [92, 70], '#27343c', 10, 6)
  const chosen = part(s, 2.6, 2.9),
    right = part(s, 4.2, 4.5)
  for (let i = 0; i < 3; i++) {
    const y = 68 + i * 25,
      wrong = i === 0 ? chosen : 0,
      good = i === 1 ? right : 0
    box(c, 174, y, 100, 19, 5, wrong ? `rgb(${mix(243, 250, wrong)},${mix(237, 222, wrong)},${mix(224, 214, wrong)})` : good ? '#d9f0dc' : '#f3ede0') // prettier-ignore
    words(c, 192, y + 7.6, [[58, 66, 46][i]!], '#6d7478')
    dot(c, 183, y + 9.5, 4.2, wrong ? '#d9583f' : good ? '#2f9e58' : '#d8cfbb')
    if (good) line(c, [[180.8, y + 9.6], [182.5, y + 11.3], [185.5, y + 7.7]], 1.3, '#fff') // prettier-ignore
    if (wrong) line(c, [[181.4, y + 7.9], [184.6, y + 11.1], [183, y + 9.5], [184.6, y + 7.9], [181.4, y + 11.1]], 1.2, '#fff') // prettier-ignore
  }
  c.globalAlpha = right
  words(c, 174, 147, [94, 60], '#2f9e58', 7, 3)
  c.globalAlpha = chosen * (1 - right)
  words(c, 174, 147, [88, 72], '#d9583f', 7, 3)
  c.globalAlpha = 1
  if (s < 2.4) digits(c, '?', 262, 48, 15, '#e8883a')
}, 5.6)
