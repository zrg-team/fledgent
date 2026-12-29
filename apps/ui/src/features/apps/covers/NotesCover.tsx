import { at, box, chance, dot, line, mix, part, shadow, words, type Point } from './draw'
import { painted } from './painted'

const notes = Array.from({ length: 17 }, (_, i) => {
  const a = i * 2.4,
    r = 12 + Math.sqrt(i) * 17
  return { x: 204 + Math.cos(a) * r * 1.22, y: 90 + Math.sin(a) * r * 0.86, r: 2.6 + chance(i) * 3.4 }
})
const links = notes.flatMap((_, i) => (i ? [[i, Math.floor(chance(i + 40) * i)], ...(i > 5 && i % 2 ? [[i, i - 5]] : [])] : [])) as [number, number][] // prettier-ignore
const colors = ['#b69cff', '#7fd6c2', '#ffc37a']

/** Papers fly in, and each one becomes notes that belong together. */
export const NotesCover = painted((c, t) => {
  const s = t % 9
  // Three papers bring five notes each. The first two notes are there from the start.
  const born = (i: number) => (i < 2 ? 1 : part(s, 0.9 + Math.floor((i - 2) / 5) * 1.7 + ((i - 2) % 5) * 0.16, 1.4 + Math.floor((i - 2) / 5) * 1.7 + ((i - 2) % 5) * 0.16)) // prettier-ignore
  const fade = 1 - part(s, 8.4, 9),
    place = (i: number): Point => [notes[i]!.x + Math.sin(t * 0.7 + i) * 1.8, notes[i]!.y + Math.cos(t * 0.6 + i * 2) * 1.8] // prettier-ignore
  c.globalAlpha = 0.25 + fade * 0.75
  for (const [a, b] of links) {
    const on = born(a) * born(b)
    if (!on) continue
    const [x, y] = place(b),
      [x2, y2] = place(a)
    line(c, [[x, y], [mix(x, x2, on), mix(y, y2, on)]], 1, '#ffffff38') // prettier-ignore
  }
  notes.forEach((n, i) => {
    const on = born(i),
      [x, y] = place(i),
      color = colors[i % 3]!
    dot(c, x, y, n.r * on * 2.1, color + '26')
    dot(c, x, y, n.r * on, color)
  })
  c.globalAlpha = 1
  for (const i of [2, 1, 0]) {
    const go = part(s, 0.3 + i * 1.7, 1.2 + i * 1.7),
      rest = part(s, 8.3, 9)
    if (go < 1) paper(mix(62 + i * 7, 180, go), mix(92 - i * 7, 90, go), 1 - go * 0.75, 1 - go ** 4, i)
    else if (rest) paper(62 + i * 7, 92 - i * 7, 0.9 + rest * 0.1, rest, i)
  }
  function paper(x: number, y: number, scale: number, alpha: number, i: number) {
    at(
      c,
      x,
      y,
      () => {
        shadow(c, () => box(c, -24, -32, 48, 64, 3.5, '#f7f2e8'), 8, 3)
        box(c, -18, -25, 27, 5, 2, ['#e2664f', '#3f7fd0', '#3a9d78'][i]!)
        words(c, -18, -14, [36, 32, 35, 24, 34, 30], '#cfc7b8', 6.6, 2.8)
      },
      -0.12 + i * 0.07,
      scale,
      alpha,
    )
  }
}, 3.6)
