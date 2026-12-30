import { chance, line, mix, part, type Point } from './draw'
import { painted } from './painted'

const inks = ['#f6d186', '#ef8354', '#5fb3b3', '#e8e2d0', '#c8553d']
const threads = 250,
  steps = 34
/** A picture that a rule draws: every line follows the same invisible wind, and none is like another. */
const pictures = new Map<number, Point[][]>()
function picture(seed: number) {
  let all = pictures.get(seed)
  if (all) return all
  const a = chance(seed) * 9,
    b = 0.009 + chance(seed + 5) * 0.007
  all = Array.from({ length: threads }, (_, i) => {
    let x = chance(i + seed * 300) * 360 - 40,
      y = chance(i + 700 + seed * 300) * 210 - 15
    return Array.from({ length: steps }, () => {
      const turn =
        Math.sin(x * b + a) * 1.7 + Math.cos(y * b * 1.5 - a) * 1.5 + Math.sin((x + y) * b * 0.6) * 0.8
      x += Math.cos(turn) * 4.4
      y += Math.sin(turn) * 4.4
      return [x, y] as const
    })
  })
  if (pictures.size > 6) pictures.clear()
  pictures.set(seed, all)
  return all
}
export const FieldCover = painted((c, t) => {
  // Start the next drawing before the last one fades away.
  const duration = 6.6,
    s = t % duration,
    index = Math.floor(t / duration)
  if (s < 4.5) {
    c.globalAlpha = 1 - part(s, 0, 4.5)
    draw(index + 4, duration)
  }
  c.globalAlpha = 1
  draw(index, s)
  function draw(seed: number, time: number) {
    picture(seed % 5).forEach((points, i) => {
      const wait = chance(i + 31) * 2.6,
        far = part(time, wait, wait + 4) * steps
      if (far < 2) return
      const shown = points.slice(0, Math.ceil(far)),
        last = points[Math.min(steps - 1, Math.ceil(far))]!,
        end = shown.at(-1)!,
        rest = far % 1
      line(c, [...shown, [mix(end[0], last[0], rest), mix(end[1], last[1], rest)]], 0.7 + chance(i + 77) ** 3 * 4.6, inks[Math.floor(chance(i + 12) * inks.length)]! + 'e0') // prettier-ignore
    })
  }
}, 5.3)
