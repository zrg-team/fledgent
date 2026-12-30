import { box, dot, line, mix, part, shadow, words, type Ctx, type Point } from './draw'
import { painted } from './painted'

const things: { y: number; color: string; draw: (c: Ctx, x: number, y: number) => void }[] = [
  {
    y: 40,
    color: '#ffb84d',
    draw: (c, x, y) => {
      box(c, x - 11, y - 9, 11, 5, 1.6, '#ffb84d')
      box(c, x - 11, y - 6, 22, 15, 2.5, '#ffb84d')
    },
  },
  {
    y: 90,
    color: '#5fc9f0',
    draw: (c, x, y) => {
      for (const i of [2, 1, 0]) {
        c.fillStyle = i % 2 ? '#3fa6cf' : '#5fc9f0'
        c.beginPath()
        c.ellipse(x, y - 7 + i * 6.5, 11, 4, 0, 0, Math.PI * 2)
        c.fill()
      }
    },
  },
  {
    y: 140,
    color: '#b8e986',
    draw: (c, x, y) => {
      dot(c, x - 5, y + 2, 6, '#b8e986')
      dot(c, x + 3, y - 2, 7.5, '#b8e986')
      box(c, x - 11, y + 1, 23, 7.5, 3.7, '#b8e986')
    },
  },
]
/** A point on the cable between the middle and a thing. */
const cable = (y: number, p: number): Point => {
  const q = 1 - p
  return [q ** 3 * 172 + 3 * q * q * p * 206 + 3 * q * p * p * 206 + p ** 3 * 244, q ** 3 * 90 + 3 * q * q * p * 90 + 3 * q * p * p * y + p ** 3 * y] // prettier-ignore
}
/** An agent is plugged in, asks, and gets answers from files, data and a service. */
export const PlugCover = painted((c, t) => {
  const s = t % 8,
    near = part(s, 0.4, 1) - part(s, 7.5, 8),
    on = part(s, 1, 1.3) - part(s, 7.3, 7.5)
  for (const thing of things) {
    line(c, Array.from({ length: 25 }, (_, i) => cable(thing.y, i / 24)), 3.4, on > 0.5 ? thing.color + '88' : '#ffffff22') // prettier-ignore
    shadow(c, () => box(c, 244, thing.y - 19, 46, 38, 9, '#26324a'), 8, 3)
    thing.draw(c, 267, thing.y)
  }
  // Questions go out, answers come back
  if (on > 0.9)
    for (let i = 0; i < 3; i++) {
      const p = (s * 0.75 + i * 0.36) % 2
      const [x, y] = cable(things[i]!.y, p < 1 ? p : 2 - p)
      dot(c, x, y, p < 1 ? 2.6 : 4, p < 1 ? '#ffffff' : things[i]!.color)
    }
  // The socket
  shadow(c, () => box(c, 136, 64, 42, 52, 10, '#e9eef7'), 12, 5)
  box(c, 143, 79, 9, 4, 2, '#8693ac')
  box(c, 143, 97, 9, 4, 2, '#8693ac')
  dot(c, 166, 90, 5, on > 0.5 ? '#35c28b' : '#c2cbdb')
  if (on > 0.5) dot(c, 166, 90, 8 + Math.sin(t * 5) * 1.2, '#35c28b33')
  const x = mix(-16, 9, near)
  line(c, [[60, 90], [96 + x, 90]], 5, '#8aa0ff') // prettier-ignore
  shadow(c, () => box(c, 98 + x, 72, 28, 36, 8, '#5b74f5'), 8, 3)
  box(c, 124 + x, 79, 18 - 10 * near, 4, 1.5, '#cfd8ff')
  box(c, 124 + x, 97, 18 - 10 * near, 4, 1.5, '#cfd8ff')
  for (let i = 0; i < 3; i++) box(c, 104 + x + i * 6, 81, 2, 18, 1, '#9cafff')
  shadow(c, () => box(c, 22, 60, 50, 60, 11, '#f4f6fd'), 10, 4)
  box(c, 32, 71, 30, 18, 6, '#26324a')
  const blink = Math.sin(t * 2.1) > 0.97 ? 0.3 : 1
  box(c, 39, 80 - 3.4 * blink, 4, 6.8 * blink, 2, '#7fe3c4')
  box(c, 51, 80 - 3.4 * blink, 4, 6.8 * blink, 2, '#7fe3c4')
  words(c, 32, 97, [30, on > 0.9 ? 12 + ((t * 14) % 18) : 12], '#b9c2d8', 7.5, 3.6)
}, 3)
