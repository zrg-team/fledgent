/*
 * A product or hero scene. Replace the speaker with your own subject. One unit is one metre, but
 * small things may be built ten times larger, as here: light and shadow then behave better.
 */
import { stage } from './kit/stage.js'
import { paint } from './kit/paint.js'
import { around, contact, floor, group, join, mesh, shape } from './kit/shape.js'

const s = stage({ light: 'studio' })

// ---------------------------------------------------------------- materials

const shell = paint.lacquer({ color: '#c8492f', flake: 0.1 })
const cloth = paint.fabric({ color: '#3b3a3c', threads: 40, size: 0.7 })
const steel = paint.metal({ color: '#d9d4cb', gloss: 0.78, brushed: true, size: 0.6 })
const dark = paint.plain({ color: '#1d1b1b', gloss: 0.5 })
const oak = paint.wood({ color: '#c08a55', boards: 1, size: 1.6 })

// ---------------------------------------------------------------- the subject

const body = mesh(shape.box(3, 2, 1.2, 0.34, 8), shell, { at: [0, 0.28, 0], name: 'shell' })
const front = mesh(shape.plate(shape.rounded(2.62, 1.62, 0.24), 0.1, { soft: 0.035 }), cloth, {
  at: [0, 1.28, 0.6],
  name: 'cloth',
})
const knob = (x, r) =>
  group(
    [
      mesh(shape.cylinder(r, 0.16, { soft: 0.025 }), steel, { name: 'knob', grain: 'up' }),
      mesh(shape.box(0.02, 0.012, r * 0.55, 0.005), dark, { at: [0, 0.155, r * 0.55] }),
      ...around(48, (a) =>
        mesh(shape.box(0.012, 0.1, 0.012, 0), steel, {
          at: [Math.cos(a) * r, 0.03, Math.sin(a) * r],
          turn: [0, (-a * 180) / Math.PI, 0],
        }),
      ),
    ],
    { at: [x, 2.27, 0] },
  )
const handle = mesh(
  shape.tube(
    [
      [-1.15, 2.2, 0],
      [-1.12, 2.72, 0],
      [-0.8, 2.98, 0],
      [0, 3.04, 0],
      [0.8, 2.98, 0],
      [1.12, 2.72, 0],
      [1.15, 2.2, 0],
    ],
    0.055,
  ),
  oak,
)
const feet = [-1.05, 1.05].flatMap((x) =>
  [-0.36, 0.36].map((z) =>
    mesh(
      shape.turned(
        [
          [0.0001, 0],
          [0.07, 0, 1],
          [0.12, 0.3, 1],
          [0.0001, 0.3],
        ],
        { smooth: false },
      ),
      oak,
      { at: [x, 0, z] },
    ),
  ),
)
const lamp = mesh(shape.ball(0.035), paint.glow({ color: '#ffb35c', power: 6 }), {
  at: [1.12, 0.62, 0.665],
})

s.subject.add(
  join(group([body, front, knob(-0.62, 0.2), knob(0, 0.28), knob(0.62, 0.2), handle, feet, lamp])),
)

// ---------------------------------------------------------------- the picture

s.scene.add(floor())
contact(s)
s.frame(s.subject, { from: [-0.55, 0.32, 1], side: 'right', fill: 0.86 })
s.spin(8)
s.run()
