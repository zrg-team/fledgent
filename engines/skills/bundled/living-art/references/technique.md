# Techniques

Each part has a tested piece of code, what it is good for, and how it goes wrong. Paste it, then change it until it belongs
to your picture. One technique alone is an exercise. Two that need each other make a picture: a flow that has to go around
something, dots that show a shape.

## Flow fields

A direction for every place, and lines that follow it. `streamlines` keeps the lines apart, so no knots and no hair balls.

```js
kind: 'canvas',
paper: '#dfe3dc',
draw({ width, height, random, noise, streamlines, brush, ramp, grain }) {
  const tone = ramp(['#17323a', '#3f7f7a', '#d9b36a', '#c1502e'])
  const [cx, cy] = [width * 0.62, height * 0.4]
  const lines = streamlines({
    // A whirl around one point, and a wind far away from it. Mix directions, never angles:
    // between 359 and 1 degree lies 0 and not 180.
    angle: (x, y) => {
      const near = Math.exp(-Math.hypot(x - cx, y - cy) / 240),
        whirl = Math.atan2(y - cy, x - cx) + 1.9,
        wind = 0.4 + 1.3 * noise(x / 520, y / 520)
      return Math.atan2(near * Math.sin(whirl) + (1 - near) * Math.sin(wind), near * Math.cos(whirl) + (1 - near) * Math.cos(wind))
    },
    gap: (x, y) => 9 + 22 * Math.min(1, Math.hypot(x - cx, y - cy) / 700),
    max: 520,
    box: [60, 60, width - 60, height - 60],
  })
  for (const line of random.shuffle(lines)) {
    const [x, y] = line[line.length >> 1], d = Math.hypot(x - cx, y - cy) / 800
    brush(line, { wide: 8 + 16 * d, colour: tone(1 - d + random.gauss(0, 0.08)), dry: 0.35 })
  }
  grain(0.3)
},
```

- Divide places by 300 to 900 for calm curves. Below 100 it looks like worms.
- Put something into the flow: an empty circle, a line it can not cross, a place where it gets narrow.
- Colour by place or by a second, larger noise. Random colours for each line are confetti.
- Wrong: thin lines with little alpha, all of one length, on black. Everybody has seen that.

## Circle packing

```js
kind: 'canvas',
paper: '#f1e7d3',
draw({ ctx, width, height, random, noise, pack, mix, grain }) {
  // How far a place is from the edge of a pear. Whole circles stay inside.
  const pear = (x, y) => {
    const u = (x - 500) / 1.0, v = y - 640
    return Math.max(330 - Math.hypot(u, v - 130), 190 - Math.hypot(u + v * 0.08, v + 260), 232 - Math.hypot(u, v + 60) * 1.0)
  }
  for (const { x, y, r } of pack({ count: 3000, min: 3.2, max: 74, gap: 1.6, fall: 3, tries: 90000, inside: pear })) {
    // Light from the upper left decides the colour, chance only disturbs it.
    const light = 0.5 - (x - 430) / 760 - (y - 560) / 1500 + random.gauss(0, 0.07)
    ctx.fillStyle = mix('#4d5a1c', '#e6c64a', Math.min(1, Math.max(0, light)))
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 7)
    ctx.fill()
    if (r > 9) {
      ctx.fillStyle = mix('#4d5a1c', '#f6e58f', Math.min(1, light + 0.22))
      ctx.beginPath()
      ctx.arc(x - r * 0.22, y - r * 0.24, r * 0.52, 0, 7)
      ctx.fill()
    }
  }
  ctx.strokeStyle = '#4a2c17'
  ctx.lineWidth = 17
  ctx.beginPath()
  ctx.moveTo(494, 208)
  ctx.quadraticCurveTo(500, 130, 552, 84)
  ctx.stroke()
  grain(0.35)
},
```

- `fall` decides the mixture: 1 gives many large circles, 4 few large ones and much sand.
- What fills the circles is the picture: rings, seeds, windows, faces of a clock. The packing is only the order.
- `inside` may be any distance: a letter, a leaf, the space between two hills.

## Reaction and diffusion

Two substances eat each other. This gives coral, fingerprints, zebras. Calculate it on a small grid, then trace it with
`contours`, and the edges stay sharp at every size. It also works for `lines`.

```js
kind: 'canvas',
paper: '#12343b',
draw({ ctx, width, height, random, noise, field, contours, path, grain }) {
  const w = 160, h = 200, n = w * h
  let a = new Float32Array(n).fill(1), b = new Float32Array(n), a2 = a.slice(), b2 = b.slice()
  for (let k = 0; k < 20; k++) {
    const [x, y] = [random.int(8, w - 9), random.int(8, h - 9)]
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) b[(y + j) * w + x + i] = 1
  }
  // feed and kill choose the pattern: 0.055 0.062 coral, 0.030 0.062 dots that divide,
  // 0.029 0.057 labyrinth, 0.039 0.058 worms and holes. Here they change slowly over the picture.
  const feed = new Float32Array(n), kill = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    const m = 0.5 + 0.5 * noise((k % w) / 70, Math.floor(k / w) / 70)
    feed[k] = 0.03 + 0.026 * m
    kill[k] = 0.0585 + 0.0035 * m
  }
  for (let step = 0; step < 3000; step++) {
    for (let y = 1; y < h - 1; y++)
      for (let k = y * w + 1; k < y * w + w - 1; k++) {
        const A = a[k], B = b[k], eat = A * B * B
        const la = 0.2 * (a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) + 0.05 * (a[k - w - 1] + a[k - w + 1] + a[k + w - 1] + a[k + w + 1]) - A
        const lb = 0.2 * (b[k - 1] + b[k + 1] + b[k - w] + b[k + w]) + 0.05 * (b[k - w - 1] + b[k - w + 1] + b[k + w - 1] + b[k + w + 1]) - B
        a2[k] = A + la - eat + feed[k] * (1 - A)
        b2[k] = B + 0.5 * lb + eat - (kill[k] + feed[k]) * B
      }
    ;[a, a2, b, b2] = [a2, a, b2, b]
  }
  const value = field(b, 0, w)
  // One height for the shape, some more inside of it for the relief.
  for (const [level, colour] of [[0.14, '#e8d8b4'], [0.24, '#e0a458'], [0.31, '#b7472a']]) {
    ctx.fillStyle = colour
    const shape = new Path2D()
    for (const line of contours(value, level, { step: 3 })) shape.addPath(path(line, true))
    ctx.fill(shape, 'evenodd')
  }
  grain(0.3)
},
```

- 3000 steps on 160 x 200 cells take one or two seconds. The time grows with the number of cells.
- Start it from something with a meaning: a ring, a word, a horizon. Pure chance gives wallpaper.

## Bending the space

Noise whose place is moved by other noise: marble, smoke, agate, wood. The secret is what you do with the number.

```glsl
vec3 paint(vec2 p) {
  p.y *= 0.62;
  vec2 q = vec2(fbm(p * 0.9 + seed.xy + loop(0.12), 4), fbm(p * 0.9 + seed.zw - loop(0.12), 4));
  vec2 r = vec2(fbm(p * 0.8 + 2.6 * q + seed.zy, 4), fbm(p * 0.8 + 2.6 * q + seed.wx, 4));
  float h = fbm(p * 0.7 + 2.2 * r, 4);
  // Soft hills say little. Edges at fixed heights turn them into stone, paper or water.
  float x = (h + 0.45) * 9.0, n = floor(x), f = x - n;
  vec3 c = blend(vec3(0.06, 0.13, 0.2), vec3(0.93, 0.87, 0.75), hash(vec2(n, 3.0)));
  c = blend(c, vec3(0.78, 0.27, 0.12), 0.85 * step(0.86, hash(vec2(n, 8.0))));
  c *= 0.86 + 0.14 * smoothstep(0.0, 0.25, f);
  return c + 0.06 * r.x;
}
```

- `h`, the length of `q`, and `r.x` are three pictures of the same movement. Give each its own duty: form, colour, light.
- Wrong: the raw number through a rainbow. That is the screen saver of 1998.
- For a loop move inputs with `loop(0.1)` to `loop(0.3)`, or let `n + 8.0 * t` count through bands that repeat.

## Shapes from distances

`circle`, `box` and `segment` say how far a point is from an edge. From this come sharp shapes, outlines, shadows and soft
seams. This is cut paper in six layers:

```glsl
float ridge(float x, float k) {
  return 0.35 - 0.3 * k + 0.24 * noise(vec2(x * (0.8 + 0.25 * k) + seed.x + k * 9.0, k)) + 0.03 * noise(vec2(x * 7.0, k + 5.0));
}
vec3 paint(vec2 p) {
  vec3 c = blend(vec3(0.98, 0.83, 0.6), vec3(0.93, 0.5, 0.35), 0.5 - 0.5 * p.y);
  float sun = circle(p - vec2(0.3, 0.72), 0.25);
  c = mix(c, vec3(0.99, 0.94, 0.8), inside(sun));
  for (float k = 0.0; k < 6.0; k++) {
    float d = p.y - ridge(p.x, k);
    // The shadow of a sheet falls on the one behind it, down and to the right.
    float s = p.y - ridge(p.x - 0.02, k) + 0.012;
    c *= 1.0 - 0.38 * smoothstep(0.075, 0.0, s) * step(0.0, d);
    vec3 sheet = blend(vec3(0.86, 0.48, 0.4), vec3(0.1, 0.17, 0.25), k / 5.0);
    sheet *= 1.0 + 0.05 * noise(p * vec2(90.0, 130.0)) + 0.1 * smoothstep(0.012, 0.0, abs(d + 0.006));
    c = mix(c, sheet, inside(d));
  }
  return c;
}
```

- `inside(d)` fills, `inside(abs(d) - 0.01)` draws an outline, `inside(d + 0.05)` makes it smaller.
- `join(a, b, 0.2)` melts two shapes. `max(a, -b)` cuts one out of the other. `mod` repeats a shape.
- For edges use `pixel`, never `fwidth`: the picture is calculated more than once for each point.

## Walking along rays

Real depth, light and shadow, for a high price: each point asks for the distance up to 60 times. Begin with
`look --seeds 2`, and keep the shapes simple. `check` says what each point costs.

```glsl
float scene(vec3 q) {
  float d = q.y + 0.75 + 0.05 * sin(q.x * 9.0 + 2.0 * noise(q.xz * 1.5));
  for (int i = 0; i < stones.length(); i++) {
    vec4 s = stones[i];
    vec3 r = q - s.xyz;
    r.y *= 1.7;
    d = join(d, (length(r) - s.w) * 0.6, 0.06);
  }
  return d;
}
vec3 paint(vec2 p) {
  vec3 from = vec3(0.0, 1.5, 4.2), ray = normalize(vec3(p * 0.42, -1.0));
  ray.yz = turn(-0.36) * ray.yz;
  float far = 0.0, d;
  for (int i = 0; i < 60; i++) {
    d = scene(from + ray * far);
    far += d;
    if (d < 0.002 || far > 12.0) break;
  }
  vec3 air = blend(vec3(0.9, 0.83, 0.74), vec3(0.55, 0.62, 0.68), 0.6 + p.y);
  if (far > 12.0) return air;
  vec3 q = from + ray * far;
  vec2 e = vec2(0.003, 0.0);
  vec3 n = normalize(vec3(scene(q + e.xyy), scene(q + e.yxy), scene(q + e.yyx)) - scene(q));
  vec3 sun = normalize(vec3(-0.7, 0.55, 0.35));
  float shadow = 1.0, s = 0.03;
  for (int i = 0; i < 24; i++) {
    float h = scene(q + sun * s);
    shadow = min(shadow, 9.0 * h / s);
    s += max(h, 0.03);
    if (shadow < 0.01) break;
  }
  float light = max(dot(n, sun), 0.0) * clamp(shadow, 0.0, 1.0);
  vec3 c = blend(vec3(0.2, 0.22, 0.3), vec3(0.97, 0.85, 0.68), 0.12 + 0.88 * light);
  return blend(c, air, smoothstep(5.0, 11.0, far));
}
```

```js
values: ({ random }) => ({
  stones: Array.from({ length: 5 }, (_, i) => {
    const r = i ? random.range(0.12, 0.42) : 0.62
    return [random.range(-1.2, 1.2), -0.75 + r * 0.35, random.range(-1.6, 0.9), r]
  }),
}),
```

- Two or three colours of light do more than materials: a warm sun, a cool sky, and air that gets lighter far away.

## Halftones

A picture made of dots of one size of ink. Print each ink under its own angle, or stripes appear.

```glsl
vec3 paint(vec2 p) {
  vec2 q = p + 0.05 * vec2(noise(p * 2.0 + seed.xy), noise(p * 2.0 + seed.zw));
  float body = circle(q - vec2(0.0, -0.05), 0.72);
  float light = clamp(0.55 + 0.75 * dot(q, normalize(vec2(-0.6, 0.8))), 0.0, 1.0);
  float back = 0.5 - 0.42 * p.y;
  vec3 c = vec3(0.96, 0.93, 0.86);
  // Darkness for each ink, then ink on ink: multiply.
  float blue = mix(0.75 * back, 1.0 - light, inside(body));
  float red = mix(0.1, 0.25 + 0.75 * (1.0 - light * light), inside(body));
  c *= mix(vec3(1.0), vec3(0.93, 0.29, 0.22), halftone(p + 0.006, red, 34.0, 15.0));
  c *= mix(vec3(1.0), vec3(0.12, 0.3, 0.55), halftone(p, blue, 34.0, 75.0));
  return c;
}
```

- 25 to 45 cells for each unit when the dots are meant to be seen, over 90 when they are only a surface.
- Angles 15, 75 and 0 or 45 degrees. Two inks and the paper give four colours.

## Lines for a pen

Draw from front to back and use `mask`: later lines stay outside. So mountains cover each other without any white paint.

```js
kind: 'lines',
size: [210, 297],
margin: 22,
paper: '#f3f1ea',
pens: [{ name: 'blue black 0.3', colour: '#1c2a3a', width: 0.3 }, { name: 'red 0.5', colour: '#c8402a', width: 0.5 }],
draw({ line, circle, mask, hatch, around, width, height, margin, noise, smoothstep }) {
  for (let k = 0; k < 74; k++) {
    // The first row stands in front, at the bottom. Rows get closer and calmer towards the horizon.
    const far = k / 73, y = height - margin - 6 - 190 * (1 - (1 - far) ** 1.5), row = []
    for (let x = margin; x <= width - margin; x += 0.7) {
      const middle = smoothstep(margin, width * 0.5, x) * smoothstep(width - margin, width * 0.5, x)
      const peak = Math.max(0, 0.25 + noise(x / 34, k / 11) + 0.35 * noise(x / 9, k / 4))
      row.push([x, y - peak * 38 * middle * (1 - 0.55 * far)])
    }
    line(row, 0)
    mask([...row, [width - margin, height], [margin, height]])
  }
  const sun = around(width * 0.64, 62, 21)
  circle(width * 0.64, 62, 21, 1)
  for (const l of hatch(sun, { angle: 0, gap: 1.3 })) line(l, 1)
},
```

- Tone comes from distance and direction: `hatch` with two angles is darker than one. Below twice the width of the pen
  between two lines the paper gets soaked.
- 0.3 mm for detail, 0.5 to 0.8 for what comes first. One coloured pen is an accent, three are a children's menu.
- A line that wobbles by 0.2 mm looks drawn. A perfect one looks printed.
- Up to about an hour is normal for one sheet. `check` names metres and minutes.
