/*
 * Furniture in real sizes. Every piece stands with its back on z = 0 and looks towards +z, so that
 * it can be pushed against a wall. `w` and `d` are the floor it needs.
 */
import * as THREE from 'three'
import { paint, random } from './paint.js'
import { group, mesh, shape } from './shape.js'

/** The colours of a home. Change them for another style: they are used by all pieces. */
export const style = {
  wood: '#b98d62',
  dark: '#3a322d',
  cloth: '#8b9a8c',
  accent: '#c46b4a',
  linen: '#efe8dc',
  front: '#e9e6de',
  stone: '#d8d3ca',
  metal: '#b9b6b0',
}
const wood = () => paint.wood({ color: style.wood, boards: 1, size: 1.8, dark: 0.3 })
const dark = () => paint.wood({ color: style.dark, boards: 1, size: 1.8, dark: 0.35 })
const cloth = (color = style.cloth) => paint.fabric({ color, size: 0.22 })
const linen = (color = style.linen) => paint.fabric({ color, size: 0.3, threads: 90 })
const front = () => paint.plain({ color: style.front, gloss: 0.35 })
const steel = () => paint.metal({ color: style.metal, gloss: 0.72 })
const black = () => paint.plain({ color: '#1b1a1a', gloss: 0.55 })
const white = () => paint.ceramic({ color: '#fbfaf7' })
const lamp = () => paint.glow({ color: '#ffd9a3', power: 1.6 })
const leaf = () => paint.plain({ color: '#4f7a45', gloss: 0.35 })

const legs = (w, d, h, material, { r = 0.02, inset = 0.05, z = 0 } = {}) =>
  [-1, 1].flatMap((x) =>
    [0, 1].map((k) =>
      mesh(shape.cylinder(r * 0.7, h, { top: r, soft: 0.003, round: 14 }), material, {
        at: [x * (w / 2 - inset), 0, z + (k ? d - inset : inset)],
        grain: 'up',
      }),
    ),
  )
const piece = (kind, w, d, parts, more) => ({
  kind,
  w,
  d,
  h: 1,
  body: group(parts, { name: kind }),
  ...more,
})
/** A soft cushion: a box that swells in the middle. */
function cushion(w, h, d, material, options) {
  const g = shape.box(w, h, d, Math.min(w, h, d) * 0.36, 5),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = Math.cos((p.getX(i) / w) * 2.4) * Math.cos((p.getZ(i) / d) * 2.4)
    p.setY(i, h / 2 + (p.getY(i) - h / 2) * (0.86 + 0.22 * Math.max(0, k)))
  }
  g.computeVertexNormals()
  return mesh(g, material, options)
}

const makers = {
  sofa({ w = 2.3, d = 0.95, color } = {}) {
    const c = cloth(color),
      n = w > 1.9 ? 3 : 2,
      inner = w - 0.36
    return piece('sofa', w, d, [
      legs(w, d, 0.12, dark(), { inset: 0.1 }),
      mesh(shape.box(w - 0.06, 0.22, d - 0.04, 0.05), c, { at: [0, 0.11, d / 2] }),
      mesh(shape.box(w - 0.1, 0.56, 0.2, 0.08, 5), c, { at: [0, 0.26, 0.12], turn: [-6, 0, 0] }),
      ...[-1, 1].map((x) =>
        mesh(shape.box(0.18, 0.46, d - 0.05, 0.07, 5), c, { at: [x * (w / 2 - 0.1), 0.14, d / 2] }),
      ),
      ...Array.from({ length: n }, (_, i) => {
        const x = (i - (n - 1) / 2) * (inner / n)
        return [
          cushion(inner / n - 0.01, 0.17, d - 0.3, c, { at: [x, 0.31, d / 2 + 0.11] }),
          cushion(inner / n - 0.03, 0.36, 0.15, c, { at: [x, 0.45, 0.26], turn: [-14, 0, 0] }),
        ]
      }),
      cushion(0.42, 0.4, 0.13, linen(style.accent), {
        at: [-inner / 2 + 0.24, 0.47, 0.42],
        turn: [-20, 14, 5],
      }),
      cushion(0.4, 0.38, 0.13, linen(), { at: [inner / 2 - 0.22, 0.47, 0.42], turn: [-20, -12, -4] }),
    ])
  },
  armchair({ color = style.accent } = {}) {
    const c = cloth(color)
    return piece('armchair', 0.8, 0.82, [
      legs(0.74, 0.78, 0.2, wood(), { inset: 0.08 }),
      mesh(shape.box(0.72, 0.16, 0.7, 0.06, 5), c, { at: [0, 0.18, 0.42] }),
      cushion(0.56, 0.15, 0.6, c, { at: [0, 0.31, 0.46] }),
      mesh(shape.box(0.72, 0.6, 0.16, 0.075, 5), c, { at: [0, 0.24, 0.1], turn: [-10, 0, 0] }),
      ...[-1, 1].map((x) =>
        mesh(shape.box(0.12, 0.34, 0.68, 0.055, 5), c, { at: [x * 0.33, 0.24, 0.42] }),
      ),
    ])
  },
  table({ w = 1.1, d = 0.6, h = 0.38 } = {}) {
    return piece('table', w, d, [
      legs(w, d, h - 0.03, wood(), { inset: 0.1, r: 0.022 }),
      mesh(shape.plate(shape.rounded(w, d, 0.14), 0.035, { soft: 0.01 }), wood(), {
        at: [0, h - 0.018, d / 2],
        turn: [-90, 0, 0],
      }),
      mesh(shape.box(0.26, 0.03, 0.19, 0.004), paint.plain({ color: style.accent }), {
        at: [-w * 0.2, h, d * 0.42],
        turn: [0, 14, 0],
      }),
      mesh(shape.box(0.23, 0.025, 0.17, 0.004), paint.plain({ color: '#e8e0d2' }), {
        at: [-w * 0.2, h + 0.03, d * 0.43],
        turn: [0, -4, 0],
      }),
      mesh(
        shape.turned(
          [
            [0.001, 0],
            [0.05, 0],
            [0.085, 0.06],
            [0.09, 0.075, 1],
            [0.08, 0.07],
            [0.001, 0.02],
          ],
          { round: 40 },
        ),
        white(),
        { at: [w * 0.22, h, d * 0.55] },
      ),
    ])
  },
  rug({ w = 2.4, d = 1.7, color = '#d9cdb9', line = style.accent } = {}) {
    const m = paint.drawing(
      (c, W, H) => {
        c.fillStyle = color
        c.fillRect(0, 0, W, H)
        const r = random(5)
        for (let i = 0; i < 26000; i++) {
          c.fillStyle = r() > 0.5 ? '#ffffff16' : '#00000014'
          c.fillRect(r() * W, r() * H, 7, 2)
        }
        c.strokeStyle = line
        c.globalAlpha = 0.75
        c.lineWidth = 9
        c.strokeRect(34, 34, W - 68, H - 68)
        c.lineWidth = 3
        c.strokeRect(54, 54, W - 108, H - 108)
      },
      { width: 1024, height: Math.round((1024 * d) / w), gloss: 0.04 },
    )
    const top = mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m, {
      at: [0, 0.013, d / 2],
      raw: true,
      shadow: false,
    })
    return piece(
      'rug',
      w,
      d,
      [mesh(shape.box(w, 0.012, d, 0.004), linen(color), { at: [0, 0, d / 2], shadow: false }), top],
      { flat: true },
    )
  },
  tv({ w = 1.8 } = {}) {
    const n = Math.max(2, Math.round(w / 0.6))
    return piece('tv', w, 0.42, [
      mesh(shape.box(w, 0.36, 0.4, 0.012), wood(), { at: [0, 0.12, 0.21] }),
      ...Array.from({ length: n }, (_, i) =>
        mesh(shape.box(w / n - 0.012, 0.32, 0.014, 0.004), front(), {
          at: [(i - (n - 1) / 2) * (w / n), 0.14, 0.412],
        }),
      ),
      legs(w, 0.4, 0.12, dark(), { inset: 0.12, r: 0.015 }),
      mesh(shape.box(1.28, 0.73, 0.035, 0.008), black(), { at: [0, 0.62, 0.06] }),
      mesh(new THREE.PlaneGeometry(1.24, 0.69), paint.plain({ color: '#0b0d10', gloss: 0.93 }), {
        at: [0, 0.985, 0.079],
        shadow: false,
      }),
      mesh(shape.box(0.5, 0.14, 0.05, 0.01), black(), { at: [0, 0.48, 0.1] }),
      mesh(
        shape.turned(
          [
            [0.001, 0],
            [0.05, 0],
            [0.075, 0.1],
            [0.03, 0.2],
            [0.035, 0.24],
          ],
          { round: 32 },
        ),
        paint.ceramic({ color: '#cfc4b2', dots: 1 }),
        { at: [w / 2 - 0.16, 0.48, 0.2] },
      ),
    ])
  },
  shelf({ w = 0.9, h = 1.95, seed = 3 } = {}) {
    const r = random(seed),
      rows = 5,
      colors = ['#c46b4a', '#e4d7c0', '#6b7d77', '#2f3f4b', '#d6a85a', '#a8917a', '#f3efe6'],
      parts = [mesh(shape.box(w, h, 0.012, 0), wood(), { at: [0, 0, 0.008] })]
    for (const x of [-1, 1])
      parts.push(
        mesh(shape.box(0.022, h, 0.3, 0.003), wood(), {
          at: [x * (w / 2 - 0.011), 0, 0.15],
          grain: 'up',
        }),
      )
    for (let i = 0; i <= rows; i++)
      parts.push(
        mesh(shape.box(w - 0.03, 0.022, 0.3, 0.003), wood(), {
          at: [0, (i * (h - 0.022)) / rows, 0.15],
        }),
      )
    for (let i = 0; i < rows; i++) {
      const y = (i * (h - 0.022)) / rows + 0.022
      let x = -w / 2 + 0.04 + r() * 0.1
      const end = w / 2 - 0.06 - r() * w * 0.4
      while (x < end) {
        const [t, high] = [0.018 + r() * 0.028, 0.19 + r() * 0.1]
        parts.push(
          mesh(
            shape.box(t, high, 0.16 + r() * 0.05, 0.002),
            paint.plain({ color: colors[(r() * colors.length) | 0], gloss: 0.2 }),
            { at: [x + t / 2, y, 0.13] },
          ),
        )
        x += t + 0.002
      }
      if (w / 2 - x > 0.2)
        parts.push(
          mesh(
            shape.turned(
              [
                [0.001, 0],
                [0.045, 0],
                [0.065, 0.07],
                [0.03, 0.15],
              ],
              { round: 28 },
            ),
            paint.ceramic({ color: i % 2 ? '#e7e0d3' : style.accent }),
            { at: [w / 2 - 0.12, y, 0.15] },
          ),
        )
    }
    return piece('shelf', w, 0.32, parts, { tall: true, h })
  },
  plant({ size = 1 } = {}) {
    const r = random(11),
      parts = [
        mesh(
          shape.turned(
            [
              [0.001, 0],
              [0.13, 0],
              [0.18, 0.3],
              [0.185, 0.34, 1],
              [0.16, 0.34],
              [0.15, 0.3],
              [0.001, 0.29],
            ],
            { round: 40 },
          ),
          paint.ceramic({ color: '#d9d0c1', dots: 1 }),
        ),
      ]
    for (let i = 0; i < 17; i++) {
      const g = new THREE.PlaneGeometry(0.17, 0.62, 4, 8),
        p = g.attributes.position
      for (let k = 0; k < p.count; k++) {
        const t = p.getY(k) / 0.62 + 0.5,
          wide = Math.max(0, Math.sin(Math.min(1, t * 1.02) * Math.PI)) ** 0.7
        p.setXYZ(
          k,
          p.getX(k) * wide,
          t * 0.62 * Math.cos(t * 0.8),
          t * t * 0.27 + Math.abs(p.getX(k)) * 0.5,
        )
      }
      g.computeVertexNormals()
      const m = leaf()
      m.side = THREE.DoubleSide
      const o = mesh(g, m, { turn: [r() * 26 - 10, 0, 0], raw: true })
      parts.push(
        group([o], {
          at: [0, 0.34 + (i / 17) * 0.62, 0],
          turn: [0, i * 137.5, 0],
          scale: 0.8 + r() * 0.4,
        }),
      )
    }
    parts.push(
      mesh(shape.cylinder(0.014, 0.66, { soft: 0.002, round: 10 }), wood(), { at: [0, 0.3, 0] }),
    )
    return piece(
      'plant',
      0.78 * size,
      0.78 * size,
      [group(parts, { at: [0, 0, 0.39 * size], scale: size })],
      { tall: true },
    )
  },
  floorlamp() {
    return piece(
      'floorlamp',
      0.42,
      0.42,
      [
        mesh(shape.cylinder(0.14, 0.02), black(), { at: [0, 0, 0.21] }),
        mesh(shape.cylinder(0.011, 1.4, { soft: 0.002, round: 12 }), black(), { at: [0, 0, 0.21] }),
        mesh(
          new THREE.CylinderGeometry(0.13, 0.2, 0.26, 40, 1, true),
          paint.glow({ color: '#ffdfb0', power: 0.95 }),
          { at: [0, 1.5, 0.21], shadow: false },
        ),
      ],
      { tall: true },
    )
  },
  dining({ w = 1.6, d = 0.85, chairs = 4 } = {}) {
    const side = Math.ceil(chairs / 2),
      parts = [
        group(
          [
            legs(w, d, 0.71, wood(), { r: 0.032, inset: 0.09 }),
            mesh(shape.plate(shape.rounded(w, d, 0.08), 0.035, { soft: 0.01 }), wood(), {
              at: [0, 0.73, d / 2],
              turn: [-90, 0, 0],
            }),
          ],
          { at: [0, 0, 0.5] },
        ),
        mesh(
          shape.turned(
            [
              [0.001, 0],
              [0.07, 0],
              [0.15, 0.07],
              [0.155, 0.08, 1],
              [0.14, 0.075],
              [0.001, 0.02],
            ],
            { round: 48 },
          ),
          paint.ceramic({ color: '#dcd2c2', dots: 1 }),
          { at: [0, 0.75, 0.5 + d / 2] },
        ),
        ...[0, 1, 2, 3].map((i) =>
          mesh(
            shape.ball(0.042, 20),
            paint.plain({ color: i % 2 ? '#d98a3a' : '#c9b03f', gloss: 0.4 }),
            { at: [Math.cos(i * 1.6) * 0.055, 0.8, 0.5 + d / 2 + Math.sin(i * 1.6) * 0.055] },
          ),
        ),
      ]
    for (let i = 0; i < chairs; i++) {
      const x = ((i % side) - (side - 1) / 2) * (w / side),
        far = i >= side
      parts.push(
        group([furniture.chair().body], {
          at: [x, 0, far ? 0.5 + d + 0.4 : 0.1],
          turn: [0, far ? 180 : 0, 0],
        }),
      )
    }
    return piece('dining', w + 0.1, d + 1, parts)
  },
  chair() {
    const m = wood()
    return piece('chair', 0.44, 0.48, [
      legs(0.42, 0.42, 0.44, m, { r: 0.017, inset: 0.04, z: 0.03 }),
      mesh(shape.plate(shape.rounded(0.43, 0.42, 0.09), 0.03, { soft: 0.01 }), cloth(), {
        at: [0, 0.455, 0.24],
        turn: [-90, 0, 0],
      }),
      ...[-1, 1].map((x) =>
        mesh(shape.cylinder(0.013, 0.4, { soft: 0.003, round: 12 }), m, {
          at: [x * 0.18, 0.44, 0.06],
          turn: [-8, 0, 0],
          grain: 'up',
        }),
      ),
      mesh(shape.plate(shape.rounded(0.43, 0.17, 0.06), 0.022, { soft: 0.008 }), m, {
        at: [0, 0.79, 0.01],
        turn: [-8, 0, 0],
      }),
    ])
  },
  bed({ w = 1.6, d = 2.08 } = {}) {
    const two = w > 1.3,
      pillow = linen('#fdfaf4'),
      blanket = linen(style.linen)
    return piece('bed', w + 0.06, d, [
      mesh(shape.box(w + 0.06, 0.96, 0.08, 0.03, 4), cloth(), { at: [0, 0.08, 0.05] }),
      mesh(shape.box(w + 0.02, 0.2, d - 0.1, 0.02), wood(), { at: [0, 0.1, d / 2 + 0.04] }),
      mesh(shape.box(w - 0.02, 0.22, d - 0.14, 0.07, 5), linen('#ffffff'), {
        at: [0, 0.28, d / 2 + 0.04],
      }),
      mesh(shape.box(w + 0.05, 0.2, d * 0.66, 0.08, 6), blanket, { at: [0, 0.345, d * 0.655] }),
      mesh(shape.box(w + 0.055, 0.05, 0.3, 0.024, 4), blanket, { at: [0, 0.52, d * 0.36] }),
      mesh(shape.box(w + 0.07, 0.03, 0.55, 0.014, 4), cloth(style.accent), { at: [0, 0.535, d * 0.8] }),
      ...(two ? [-1, 1] : [0]).flatMap((x) => [
        cushion(0.66, 0.17, 0.42, pillow, { at: [(x * w) / 4, 0.49, 0.33], turn: [16, 0, 0] }),
      ]),
      two && cushion(0.44, 0.32, 0.12, linen(style.accent), { at: [0, 0.52, 0.52], turn: [-24, 0, 0] }),
    ])
  },
  nightstand() {
    return piece('nightstand', 0.45, 0.4, [
      mesh(shape.box(0.45, 0.34, 0.38, 0.01), wood(), { at: [0, 0.14, 0.2] }),
      ...[0, 1].map((i) =>
        mesh(shape.box(0.41, 0.14, 0.012, 0.004), front(), { at: [0, 0.165 + i * 0.155, 0.395] }),
      ),
      legs(0.44, 0.38, 0.14, dark(), { r: 0.013 }),
      mesh(
        shape.turned(
          [
            [0.001, 0],
            [0.055, 0],
            [0.07, 0.06],
            [0.03, 0.13],
            [0.012, 0.18],
          ],
          { round: 32 },
        ),
        paint.ceramic({ color: style.accent }),
        { at: [0, 0.48, 0.2] },
      ),
      mesh(
        new THREE.CylinderGeometry(0.075, 0.115, 0.15, 36, 1, true),
        paint.glow({ color: '#ffdfb0', power: 1 }),
        { at: [0, 0.72, 0.2], shadow: false },
      ),
    ])
  },
  wardrobe({ w = 1.6, h = 2.15 } = {}) {
    const n = Math.max(2, Math.round(w / 0.5))
    return piece(
      'wardrobe',
      w,
      0.6,
      [
        mesh(shape.box(w, h, 0.57, 0.006), wood(), { at: [0, 0, 0.29], grain: 'up' }),
        ...Array.from({ length: n }, (_, i) => [
          mesh(shape.box(w / n - 0.006, h - 0.1, 0.02, 0.004), front(), {
            at: [(i - (n - 1) / 2) * (w / n), 0.07, 0.585],
          }),
          mesh(shape.box(0.012, 0.5, 0.018, 0.004), wood(), {
            at: [(i - (n - 1) / 2) * (w / n) + (i % 2 ? -1 : 1) * (w / n / 2 - 0.045), 0.85, 0.602],
            grain: 'up',
          }),
        ]),
      ],
      { tall: true, h },
    )
  },
  desk({ w = 1.3 } = {}) {
    return piece('desk', w, 1.1, [
      legs(w, 0.62, 0.71, wood(), { r: 0.02 }),
      mesh(shape.box(w, 0.028, 0.64, 0.006), wood(), { at: [0, 0.71, 0.32] }),
      mesh(shape.box(0.34, 0.008, 0.24, 0.003), steel(), { at: [0, 0.738, 0.38] }),
      mesh(shape.box(0.34, 0.23, 0.007, 0.003), black(), { at: [0, 0.745, 0.255], turn: [-16, 0, 0] }),
      mesh(shape.cylinder(0.06, 0.012), black(), { at: [w / 2 - 0.16, 0.738, 0.2] }),
      mesh(
        shape.tube(
          [
            [w / 2 - 0.16, 0.745, 0.2],
            [w / 2 - 0.15, 0.98, 0.17],
            [w / 2 - 0.24, 1.12, 0.27],
          ],
          0.007,
        ),
        black(),
      ),
      mesh(
        shape.turned(
          [
            [0.012, 0.07],
            [0.03, 0.06],
            [0.055, 0],
          ],
          { round: 28 },
        ),
        black(),
        { at: [w / 2 - 0.25, 1.07, 0.28], turn: [24, 0, -14] },
      ),
      ...[0, 1, 2].map((i) =>
        mesh(
          shape.box(0.15, 0.022, 0.21, 0.002),
          paint.plain({ color: [style.accent, '#e7ded0', '#5f706b'][i], gloss: 0.2 }),
          { at: [-w / 2 + 0.16, 0.738 + i * 0.022, 0.25], turn: [0, i * 7 - 6, 0] },
        ),
      ),
      group([furniture.chair().body], { at: [0, 0, 1.05], turn: [0, 180, 0] }),
    ])
  },
  /** A kitchen front. `parts` counts 60 cm units; the sink goes to `sink`, the hob to `hob`. */
  kitchen({ parts: n = 4, sink = 1, hob = n - 1, upper = [], tall = 0 } = {}) {
    const w = n * 0.6,
      x = (i) => (i - (n - 1) / 2) * 0.6,
      list = []
    for (let i = 0; i < n; i++) {
      if (i < tall) {
        list.push(
          mesh(shape.box(0.594, 2.12, 0.6, 0.008), i ? front() : steel(), { at: [x(i), 0.06, 0.31] }),
          mesh(shape.box(0.014, 0.6, 0.02, 0.004), black(), { at: [x(i) + 0.24, 1.05, 0.62] }),
          mesh(shape.box(0.594, 0.006, 0.61, 0), black(), { at: [x(i), 0.86, 0.312] }),
        )
        continue
      }
      list.push(mesh(shape.box(0.6, 0.76, 0.56, 0.002), front(), { at: [x(i), 0.1, 0.28] }))
      if (i === hob)
        list.push(
          mesh(shape.box(0.59, 0.58, 0.02, 0.006), black(), { at: [x(i), 0.24, 0.575] }),
          mesh(shape.box(0.46, 0.016, 0.03, 0.006), steel(), { at: [x(i), 0.77, 0.6] }),
        )
      else
        list.push(
          ...[0.12, 0.62].map((y, k) =>
            mesh(shape.box(0.592, k ? 0.236 : 0.49, 0.02, 0.004), front(), { at: [x(i), y, 0.575] }),
          ),
          mesh(shape.box(0.3, 0.01, 0.014, 0.003), wood(), { at: [x(i), 0.6, 0.588] }),
        )
    }
    const from = tall * 0.6,
      top = w - from,
      mid = from / 2
    list.push(
      mesh(shape.box(w, 0.1, 0.5, 0), dark(), { at: [0, 0, 0.27] }),
      mesh(
        shape.box(top, 0.035, 0.62, 0.005),
        paint.marble({ color: '#efece6', size: 1.8, gloss: 0.7 }),
        { at: [mid, 0.86, 0.31] },
      ),
      mesh(
        shape.box(top, 0.52, 0.012, 0),
        paint.tiles({
          color: style.stone,
          joint: '#f4f1eb',
          across: 6,
          down: 12,
          shift: 0.5,
          size: 0.9,
          gloss: 0.75,
        }),
        { at: [mid, 0.895, 0.006] },
      ),
    )
    if (sink >= tall)
      list.push(
        mesh(shape.box(0.46, 0.012, 0.38, 0.005), steel(), { at: [x(sink), 0.888, 0.32] }),
        mesh(shape.box(0.4, 0.004, 0.32, 0.001), black(), { at: [x(sink), 0.899, 0.32] }),
        mesh(
          shape.tube(
            [
              [0, 0.89, 0.07],
              [0, 1.16, 0.07],
              [0, 1.2, 0.14],
              [0, 1.1, 0.22],
            ],
            0.011,
          ),
          steel(),
          { at: [x(sink), 0, 0] },
        ),
      )
    list.push(
      mesh(shape.box(0.56, 0.006, 0.48, 0.002), paint.plain({ color: '#101113', gloss: 0.9 }), {
        at: [x(hob), 0.895, 0.31],
      }),
    )
    for (const i of upper)
      if (i >= tall)
        list.push(
          i === hob
            ? mesh(shape.box(0.56, 0.1, 0.42, 0.01), black(), { at: [x(i), 1.52, 0.22] })
            : mesh(shape.box(0.594, 0.7, 0.34, 0.006), wood(), { at: [x(i), 1.46, 0.17], grain: 'up' }),
        )
    if (upper.includes(hob))
      list.push(mesh(shape.box(0.26, 0.6, 0.26, 0.005), black(), { at: [x(hob), 1.6, 0.16] }))
    const other = [...Array(n).keys()].find((i) => i >= tall && i !== sink && i !== hob)
    if (other !== undefined)
      list.push(
        mesh(
          shape.turned(
            [
              [0.001, 0],
              [0.05, 0],
              [0.06, 0.12],
              [0.05, 0.16, 1],
              [0.044, 0.15],
            ],
            { round: 28 },
          ),
          paint.ceramic({ color: style.accent }),
          { at: [x(other), 0.895, 0.18] },
        ),
        mesh(shape.box(0.3, 0.018, 0.2, 0.006), wood(), {
          at: [x(other) + 0.02, 0.895, 0.4],
          turn: [0, 9, 0],
        }),
      )
    return piece('kitchen', w, 0.64, list, { tall: tall > 0 })
  },
  basin({ w = 0.8 } = {}) {
    return piece('basin', w, 0.5, [
      mesh(shape.box(w, 0.42, 0.44, 0.008), wood(), { at: [0, 0.38, 0.23] }),
      mesh(shape.box(w + 0.02, 0.03, 0.48, 0.006), paint.marble({ size: 1.4 }), { at: [0, 0.8, 0.24] }),
      mesh(
        shape.turned(
          [
            [0.001, 0],
            [0.12, 0],
            [0.19, 0.11],
            [0.195, 0.125, 1],
            [0.175, 0.12],
            [0.001, 0.03],
          ],
          { round: 48 },
        ),
        white(),
        { at: [0, 0.83, 0.26] },
      ),
      mesh(
        shape.tube(
          [
            [0, 0.83, 0.05],
            [0, 1.06, 0.05],
            [0, 1.08, 0.12],
            [0, 1.03, 0.17],
          ],
          0.011,
        ),
        steel(),
      ),
      mesh(
        shape.cylinder(0.33, 0.018, { soft: 0.004 }),
        paint.plain({ color: '#dfe8ea', gloss: 0.97, metal: 1 }),
        { at: [0, 1.52, 0.005], turn: [90, 0, 0] },
      ),
      mesh(shape.ring(0.335, 0.012), wood(), { at: [0, 1.52, 0.014] }),
    ])
  },
  toilet() {
    return piece('toilet', 0.4, 0.68, [
      mesh(shape.box(0.38, 1.05, 0.14, 0.01), front(), { at: [0, 0, 0.07] }),
      mesh(shape.box(0.2, 0.13, 0.012, 0.005), steel(), { at: [0, 0.86, 0.145] }),
      mesh(shape.box(0.35, 0.3, 0.5, 0.14, 7), white(), { at: [0, 0.12, 0.4] }),
      mesh(shape.box(0.36, 0.035, 0.46, 0.016, 5), white(), { at: [0, 0.42, 0.4] }),
    ])
  },
  shower({ w = 0.9, d = 0.9 } = {}) {
    return piece(
      'shower',
      w,
      d,
      [
        mesh(shape.box(w, 0.05, d, 0.012), paint.plain({ color: '#e9e7e2', gloss: 0.6 }), {
          at: [0, 0, d / 2],
        }),
        mesh(shape.box(w, 2, 0.01, 0), paint.glass({ clear: 0.88 }), {
          at: [0, 0.05, d - 0.01],
          shadow: false,
        }),
        mesh(shape.box(w, 0.016, 0.018, 0), steel(), { at: [0, 2.04, d - 0.01] }),
        mesh(
          shape.tube(
            [
              [0, 1.0, 0.04],
              [0, 2.08, 0.04],
              [0, 2.14, 0.12],
              [0, 2.12, 0.34],
            ],
            0.01,
          ),
          steel(),
        ),
        mesh(shape.cylinder(0.12, 0.014), steel(), { at: [0, 2.09, 0.34] }),
        mesh(shape.box(0.16, 0.05, 0.05, 0.012), steel(), { at: [0, 1.0, 0.04] }),
      ],
      { tall: true, h: 2 },
    )
  },
  tub({ w = 1.7 } = {}) {
    const inner = shape.rounded(w - 0.16, 0.6, 0.24),
      rim = shape.plate(shape.rounded(w, 0.76, 0.3), 0.05, {
        soft: 0.018,
        holes: [new THREE.Path(inner.getPoints(20))],
      })
    return piece('tub', w, 0.8, [
      mesh(
        shape.plate(shape.rounded(w - 0.06, 0.7, 0.28), 0.5, {
          soft: 0.02,
          holes: [new THREE.Path(inner.getPoints(20))],
        }),
        white(),
        { at: [0, 0.27, 0.39], turn: [-90, 0, 0] },
      ),
      mesh(rim, white(), { at: [0, 0.53, 0.39], turn: [-90, 0, 0] }),
      mesh(new THREE.ShapeGeometry(inner), paint.plain({ color: '#dcebec', gloss: 0.92 }), {
        at: [0, 0.36, 0.39],
        turn: [-90, 0, 0],
      }),
      mesh(
        shape.tube(
          [
            [w / 2 - 0.3, 0.5, 0.02],
            [w / 2 - 0.3, 0.76, 0.02],
            [w / 2 - 0.3, 0.78, 0.12],
          ],
          0.012,
        ),
        steel(),
      ),
      // A towel over the edge.
      mesh(shape.box(0.42, 0.024, 0.13, 0.01), cloth(style.accent), { at: [-w / 5, 0.575, 0.71] }),
      mesh(shape.box(0.42, 0.36, 0.022, 0.01), cloth(style.accent), { at: [-w / 5, 0.235, 0.782] }),
    ])
  },
  washer() {
    return piece('washer', 0.6, 0.6, [
      mesh(shape.box(0.6, 0.85, 0.58, 0.012), white(), { at: [0, 0, 0.29] }),
      mesh(shape.ring(0.17, 0.02), steel(), { at: [0, 0.42, 0.585] }),
      mesh(shape.cylinder(0.16, 0.01), paint.plain({ color: '#22282c', gloss: 0.92 }), {
        at: [0, 0.42, 0.58],
        turn: [90, 0, 0],
      }),
    ])
  },
  bench({ w = 1 } = {}) {
    return piece('bench', w, 0.36, [
      legs(w, 0.34, 0.4, wood()),
      mesh(shape.box(w, 0.03, 0.35, 0.008), wood(), { at: [0, 0.4, 0.18] }),
      cushion(w - 0.05, 0.06, 0.32, cloth(), { at: [0, 0.43, 0.18] }),
      mesh(shape.box(w, 0.09, 0.02, 0.005), wood(), { at: [0, 1.65, 0.012] }),
      ...Array.from({ length: 4 }, (_, i) =>
        mesh(shape.cylinder(0.013, 0.07, { round: 16 }), black(), {
          at: [(i - 1.5) * (w / 4.4), 1.69, 0.02],
          turn: [70, 0, 0],
        }),
      ),
      mesh(shape.box(0.34, 0.72, 0.1, 0.045, 5), cloth(style.accent), {
        at: [-0.35 * (w / 4.4) * 4, 0.95, 0.1],
        turn: [3, 0, 0],
      }),
    ])
  },
  /** A picture: shapes in the colours of the home, or `draw(ctx, w, h)`. Hangs on the wall. */
  picture({ w = 0.7, h = 0.9, seed = 1, draw } = {}) {
    const m = paint.drawing(
      draw ??
        ((c, W, H) => {
          const r = random(seed),
            tones = [style.accent, style.cloth, style.wood, style.dark, '#e2b65f']
          c.fillStyle = '#f3ecdf'
          c.fillRect(0, 0, W, H)
          for (let i = 0; i < 5; i++) {
            c.fillStyle = tones[(i + seed) % 5]
            c.globalAlpha = 0.92
            c.beginPath()
            if (i % 2)
              c.arc(W * (0.25 + r() * 0.5), H * (0.2 + r() * 0.45), W * (0.1 + r() * 0.16), 0, 7)
            else
              c.ellipse(
                W * (0.2 + r() * 0.6),
                H * (0.62 + r() * 0.36),
                W * (0.3 + r() * 0.3),
                H * (0.1 + r() * 0.13),
                r() - 0.5,
                0,
                7,
              )
            c.fill()
          }
        }),
      { width: 512, height: Math.round((512 * h) / w), gloss: 0.3 },
    )
    return piece(
      'picture',
      w,
      0.03,
      [
        mesh(shape.box(w, h, 0.028, 0.004), dark(), { at: [0, 0, 0.016] }),
        mesh(new THREE.PlaneGeometry(w - 0.05, h - 0.05), m, {
          at: [0, h / 2, 0.032],
          raw: true,
          shadow: false,
        }),
      ],
      { hangs: true },
    )
  },
  pendant({ drop = 0.9, r = 0.22 } = {}) {
    return piece(
      'pendant',
      0.5,
      0.5,
      [
        mesh(shape.cylinder(0.004, drop, { soft: 0.001, round: 8 }), black(), {
          at: [0, -drop, 0],
          shadow: false,
        }),
        mesh(
          shape.turned(
            [
              [0.02, 0.17],
              [0.09, 0.15],
              [r, 0.02],
              [r + 0.004, 0],
              [r - 0.012, 0.012],
              [0.08, 0.135],
              [0.02, 0.15],
            ],
            { round: 48 },
          ),
          paint.plain({ color: style.accent, gloss: 0.45 }),
          { at: [0, -drop - 0.16, 0] },
        ),
        mesh(shape.ball(0.055, 20), lamp(), { at: [0, -drop - 0.1, 0], shadow: false }),
      ],
      { hangs: true },
    )
  },
}
// Six equal chairs are built once and then copied.
const made = new Map()
/** All pieces by name: `furniture.sofa({ w: 2.2 })` gives { kind, w, d, body }. */
export const furniture = Object.fromEntries(
  Object.entries(makers).map(([kind, make]) => [
    kind,
    (options = {}) => {
      if (options.draw) return make(options)
      const key = kind + JSON.stringify(options) + style.cloth + style.wood
      if (!made.has(key)) made.set(key, make(options))
      const one = made.get(key)
      return { ...one, body: one.body.clone() }
    },
  ]),
)
