import { box, clamp, dot, part, pointer } from './draw'
import { painted } from './painted'

const long = 168,
  round = 18,
  colors = [
    [14, 88],
    [196, 78],
    [268, 66],
  ] as const
const knot = (a: number) => {
  const r = 1 + 0.42 * Math.cos(3 * a)
  return [r * Math.cos(2 * a), r * Math.sin(2 * a), 0.56 * Math.sin(3 * a)] as const
}
type P = [number, number, number]
const minus = (a: readonly number[], b: readonly number[]): P => [
  a[0]! - b[0]!,
  a[1]! - b[1]!,
  a[2]! - b[2]!,
]
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] // prettier-ignore
const unit = (a: P): P => {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
/** Normals of the tube, worked out once. Each point lies on its normal, away from the middle line. */
const skin = Array.from({ length: long }, (_, i) => {
  const a = (i / long) * Math.PI * 2,
    here = knot(a),
    ahead = unit(minus(knot(a + 0.01), here)),
    side = unit(cross(ahead, [here[0], here[1], 0.4])),
    up = cross(side, ahead)
  return Array.from({ length: round }, (_, j) => {
    const b = (j / round) * Math.PI * 2,
      n: P = [0, 1, 2].map((k) => side[k]! * Math.cos(b) + up[k]! * Math.sin(b)) as P
    return { n, p: [0, 1, 2].map((k) => here[k]! + n[k]! * 0.27) as P }
  })
})
const lamp = unit([-0.5, 0.75, 0.62])

/** A shining object that visitors of a page can turn and give another colour. */
export const KnotCover = painted((c, t) => {
  const s = t % 9,
    pick = Math.floor(s / 3),
    turn = t * 0.55,
    tip = 0.42 + Math.sin(t * 0.4) * 0.18
  const cos = Math.cos(turn),
    sin = Math.sin(turn),
    ct = Math.cos(tip),
    st = Math.sin(tip)
  const move = ([x, y, z]: P): P => {
    const x1 = x * cos + z * sin,
      z1 = z * cos - x * sin
    return [x1, y * ct - z1 * st, z1 * ct + y * st]
  }
  const glow = c.createRadialGradient(160, 156, 4, 160, 156, 92)
  glow.addColorStop(0, '#0000006e')
  glow.addColorStop(1, '#00000000')
  c.save()
  c.translate(0, 125)
  c.scale(1, 0.2)
  c.fillStyle = glow
  c.fillRect(50, 60, 220, 190)
  c.restore()
  const all = skin.map((ring) => ring.map((v) => ({ p: move(v.p), n: move(v.n) }))),
    faces: { z: number; at: P[]; light: number; shine: number; edge: number }[] = []
  for (let i = 0; i < long; i++)
    for (let j = 0; j < round; j++) {
      const q = [all[i]![j]!, all[(i + 1) % long]![j]!, all[(i + 1) % long]![(j + 1) % round]!, all[i]![(j + 1) % round]!] // prettier-ignore
      const n = unit([0, 1, 2].map((k) => q.reduce((sum, v) => sum + v.n[k]!, 0)) as P)
      if (n[2] < -0.12) continue
      const half = unit([lamp[0], lamp[1], lamp[2] + 1])
      faces.push({
        z: q[0]!.p[2] + q[2]!.p[2],
        at: q.map((v) => v.p),
        light: clamp(n[0] * lamp[0] + n[1] * lamp[1] + n[2] * lamp[2]),
        shine: clamp(n[0] * half[0] + n[1] * half[1] + n[2] * half[2]) ** 46,
        edge: (1 - clamp(n[2])) ** 3,
      })
    }
  faces.sort((a, b) => a.z - b.z)
  const [hue, sat] = colors[pick]!
  c.lineWidth = 0.35
  for (const f of faces) {
    const tone = `hsl(${hue + f.light * 16 + f.edge * 34} ${sat - f.shine * 40}% ${15 + f.light * 44 + f.shine * 48 + f.edge * 26}%)`
    c.fillStyle = c.strokeStyle = tone
    c.beginPath()
    for (const p of f.at) {
      const near = 45 / (1 - p[2] * 0.13)
      c.lineTo(160 + p[0] * near, 82 - p[1] * near)
    }
    c.closePath()
    c.fill()
    c.stroke()
  }
  box(c, 122, 158, 76, 16, 8, '#ffffff1f')
  colors.forEach(([h, sat], i) => {
    if (i === pick) dot(c, 138 + i * 22, 166, 6.2, '#ffffff')
    dot(c, 138 + i * 22, 166, 4.6, `hsl(${h} ${sat}% 56%)`)
  })
  const next = (pick + part(s % 3, 1.9, 2.7)) % 3
  pointer(c, 140 + (pick === 2 ? (2 - part(s % 3, 1.9, 2.7) * 2) : next) * 22, 168, part(s % 3, 2.8, 2.9) - part(s % 3, 2.92, 3)) // prettier-ignore
}, 4.2)
