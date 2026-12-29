# Product, hero, diorama

## Build the subject

Begin with real sizes. Look up or estimate width, height and depth, and write them as numbers at the
top. Then work from large to small: main body, parts, joints, small things.

```js
import { ease, stage, THREE } from './kit/stage.js'
import { paint } from './kit/paint.js'
import { around, contact, floor, group, join, mesh, shape } from './kit/shape.js'

const s = stage({ light: 'studio', look: { back: ['#f3ece4', '#cbb9a6'] } })
const steel = paint.metal({ color: '#d9d4cb', gloss: 0.8, brushed: true })
const knob = mesh(shape.cylinder(0.2, 0.16, { soft: 0.02 }), steel, { at: [0, 1, 0], turn: [90, 0, 0] })
s.subject.add(join(group([knob])))
s.scene.add(floor())
contact(s)
s.frame(s.subject, { from: [-0.55, 0.32, 1], side: 'right', fill: 0.86 })
s.spin(8)
s.run()
```

**Shapes.** All stand on their own y = 0, except `ball`, `ring`, `capsule`, `tube` and `plate`, which
have their middle at 0. `soft` is the radius of the edges.

| Shape | For |
| --- | --- |
| `box(w, h, d, soft)` | bodies, furniture, buttons |
| `turned([[radius, height], ...])` | bottles, cups, lamps, wheels, knobs. `[r, y, 1]` is a sharp corner |
| `cylinder(r, h, { top, soft })` | feet, poles, screws |
| `plate(outline, thick, { soft, holes })` | anything cut from a sheet: arches, letters, gears, cases |
| `rounded(w, h, r)`, `smooth(points)` | outlines for `plate` |
| `tube(points, r)` | cables, handles, frames |
| `ball`, `ring`, `capsule` | the rest |

`turned` and `plate` make most things look designed. Draw the outline with 8 to 15 points, not 3.
`around(12, (angle, i) => mesh(...))` places hour marks, holes and screws. For a free form, move the
points of a `THREE.PlaneGeometry` or build a `BufferGeometry`, then `computeVertexNormals()`.

**Materials.** `paint.plain`, `clay`, `lacquer`, `ceramic`, `metal` (`brushed`), `glass` (`thick` bends
light and costs a second drawing), `glow`, `wood` (`boards: 1` for one piece), `fabric`, `leather`,
`plaster`, `concrete`, `marble`, `tiles`, `asphalt`, `grass`, `drawing(size, draw)` for labels and
screens, and `water()`. `size` says how many metres one repeat covers: set it to fit the thing.
Two or three materials that differ in gloss are richer than six colours. Materials with the same
options are shared. Use `.clone()` before you change the colour of one later.

## Light

| Rig | For |
| --- | --- |
| `studio` | products, true colours, bright background |
| `dark` | metal, glass, watches, sound: thin lights along the edges |
| `clay` | friendly models, paper, toys |
| `day`, `golden` | outside. `golden` is the easiest way to a beautiful picture |
| `night` | needs own warm lamps: `paint.glow`, `THREE.PointLight` |

Change single values with `look`: `back` (middle and edge of the background), `exposure`,
`sun: { color, power, from, soft }`, `rim`, `fill`, `envPower`, `bloom`, `bloomFrom`, `contrast`,
`color`, `vignette`, `fog`. `s.relight('dark', { back: [...] })` changes it while running, for example
together with the colour of a product. Metal shows what is around it: turn it or the sun a little until
a long highlight runs along the form.

## Camera and words

- `s.frame(object, { from, fill, side })` fits it into every window. `side: 'right'` leaves room for a
  headline at the left, and on a phone below. Products look calm with `fov` 28 to 35.
- Three-quarter views from slightly above (`from: [-0.6, 0.3, 1]`) explain most things best.
- `s.fly(from, at, seconds)` goes to a detail. Text and camera change together. Set `s.touched = true`
  while a detail is shown, and call `s.frame` to go back.
- `s.move(1.5, (t) => ..., ease.inOut)` moves parts. A view that takes the thing apart along one
  axis, or a change of colour, turns a picture into something people play with.
- `s.calm` is true when the visitor wants less motion. `spin` and `fly` respect it already.

## Outside

`kit/nature.js`: `scatter(count, radius, { gap, from, free, seed, scale })` gives places for
`forest(spots, { kind, color })` (round, pine, poplar, palm, bush), `rocks`, `tufts`, `clouds` and
`copies(geometry, material, spots)`. `hills(wide, seed)` gives a height for `land(height, { size, color })`.
Call `wind(time)` in `run`. A small world on a round or square plate looks better than an endless plain.
For distances that do not fit, such as planets, choose sizes that look good and say so on the page.
