# The tools of a piece

`art/NAME/index.html` begins with `window.piece = { ... }`. Below it stand the tools, which the script writes again. Nothing is
loaded from anywhere.

| Field | Meaning |
| --- | --- |
| `title`, `about` | The words on the wall, in the language of the user. `<html lang="vi">` makes the buttons Vietnamese. |
| `kind` | `canvas`, `shader` or `lines` |
| `size` | `[1000, 1250]`: the units you draw in, the same at every resolution. For `lines` millimetres. |
| `seed` | The variant that is shown first. Choose the best one at the end. |
| `sliders` | `{ wind: { label: 'Wind', min: 0, max: 2, step: 0.1, value: 1 } }`, two to four of them |
| `loop` | Seconds of one round. `t` goes from 0 to 1, and 1 must look like 0. Leave it out for a still picture. |
| `paper`, `wall` | Ground of the picture, colour of the wall (found by itself) |
| `pens`, `margin` | For `lines`: `[{ name, colour, width }]` in millimetres |
| `grain` | For `shader`: 0.02 to 0.06 |

## Everywhere in `draw({ ... })`, and in `values({ ... })` of a shader

- `random()` 0 to 1, `random.range(a, b)`, `.int(a, b)`, `.pick(list)`, `.chance(0.3)`, `.gauss(middle, spread)`,
  `.shuffle(list)`, `.weighted([['red', 1], ['blue', 5]])`. `random.fork('trees')` is a row of its own: use one for each part,
  then a slider for the grass does not move the trees.
- `noise(x, y)`, `noise(x, y, z)` about -1 to 1. `noise.fbm(x, y, { octaves: 5 })` with fine detail, `noise.curl(x, y)` a flow
  `[u, v]`, `noise.loop(x, y, t)` comes back at `t = 1`.
- Colour: `oklch(0.7, 0.12, 40)`, `mix(a, b, 0.5)`, `fade(colour, 0.3)`, `ramp([a, b, c])` gives a function from 0..1.
- Shapes are lists of `[x, y]`: `around(x, y, r)`, `curve(points, { closed })` a soft line through points, `ribbon(points, wide)` the
  outline of a stroke, `hatch(outline, { angle, gap })`, `contours(value, levels)` lines of equal height, `within(outline)` a
  test for places, `cut(line, keep)` the parts where `keep(x, y)` is true, `simple(points)`, `long(points)`.
- Filling space: `scatter(gap)` points without a grid, `pack({ count, min, max, gap, inside })` circles,
  `streamlines({ angle, gap, max, inside })` lines that follow a direction and keep apart.
- `field(value, step)` a quick copy of a slow function. `field(numbers, 0, columns)` reads a grid you calculated.
- `sliders.wind`, `t`, `seed`, `width`, `height`, `clamp`, `lerp`, `smoothstep(a, b, x)`, `TAU`.

## Only `canvas`

- `ctx` is an ordinary 2D context that counts in the units of the piece. `path(points, closed)` for `ctx.fill` and `ctx.stroke`.
- `brush(points, { wide, colour, dry, spread, hairs, press })`: a stroke with single hairs. `dry` 0.1 wet, 0.5 nearly empty.
- `layer((c) => { ... }, { blend: 'multiply', alpha, blur, mask: (c) => { ... } })` draws on a sheet of its own first.
- `grain(0.3)` at the end. For filters: `ctx.filter = blur(4)`. A plain `blur(4px)` or `shadowBlur` changes with the resolution.
- `*draw() { ... yield ... }` lets people watch the picture grow. Leave the star out for moving pieces.

## Only `lines`

- `line(points, pen)`, `circle(x, y, r, pen)`. Pens count from 0. What leaves the margin is cut off.
- `mask(outline)` or `mask((x, y) => true or false)`: later lines stay out of this place. So draw from front to back.
- Order, joining of ends and the way of the pen are done by the tools.

## Only `shader`

`code` holds GLSL ES 3.00 with `vec3 paint(vec2 p)`. `p` is 0 in the middle and -1 to 1 along the short side, y goes up. Every
slider is a `float`. What `values({ random })` returns is there under its name: numbers, points `[x, y]`, colours `'#c1502e'`
as `vec3`, and lists of them as arrays, with `name.length()`.

- `hash(cell)`, `hash2(cell)`, `noise(p)` for `vec2` and `vec3`, `fbm(p, octaves)`, `cells(p)` with the distances to two points and a number,
  `loop(r)` a point on a circle for movement without a seam, `seed` four numbers to add to places.
- `oklch(l, c, h)`, `blend(a, b, x)`, `turn(angle)`, `circle(p, r)`, `box(p, half)`, `segment(p, a, b)`, `join(a, b, k)`, `inside(d)`,
  `halftone(p, value, cells, angle)`, `pixel` the size of one point, `TAU`.
- No `fwidth`. No names such as `sample`, `filter`, `input`, `output`, `half`, `active`: GLSL keeps them.
- Numbers need a dot: `2.0`. An error names the line in the file.

## The page

Seed, sliders and buttons stand next to the picture like the label in a gallery. The address holds seed and sliders, so a
link brings the same picture. N gives a new seed, Back the one before, H hides the words, F fills the screen.
`PNG` has 5000 points on the long side, `SVG` is for a plotter, `Film` is one round of the loop as MP4.
