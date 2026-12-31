// The page is made of plain scripts that share one name, so it also opens with a double click.
const Fl = {}

/** Numbers, vectors, matrices and colors. Matrices are column by column, as WebGL reads them. */
Fl.math = (() => {
  const { sin, cos, tan, sqrt, hypot, floor, PI } = Math
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
  const mix = (a, b, t) => a + (b - a) * t
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
  /** Moves toward a value at the same speed on every screen, however many pictures it shows. */
  const ease = (from, to, speed, dt) => mix(from, to, 1 - Math.exp(-speed * dt))
  const out = (t) => 1 - (1 - t) ** 3
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
  const back = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

  /** The same numbers on every visit. */
  function random(seed) {
    let a = seed >>> 0
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    next.between = (lo, hi) => lo + (hi - lo) * next()
    next.whole = (lo, hi) => lo + floor(next() * (hi - lo + 1))
    next.pick = (list) => list[floor(next() * list.length)]
    return next
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const unit = (a) => times(a, 1 / (hypot(...a) || 1))
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

  function multiply(a, b, to = new Float32Array(16)) {
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        to[c * 4 + r] =
          a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
    return to
  }
  /** `shift` moves the picture on the screen without turning the camera, to leave room for text. */
  function perspective(fov, aspect, near, far, shift = [0, 0]) {
    const f = 1 / tan(fov / 2),
      m = new Float32Array(16)
    m[0] = f / aspect
    m[5] = f
    m[8] = -shift[0]
    m[9] = -shift[1]
    m[10] = (far + near) / (near - far)
    m[11] = -1
    m[14] = (2 * far * near) / (near - far)
    return m
  }
  function orthographic(half, near, far) {
    const m = new Float32Array(16)
    m[0] = 1 / half
    m[5] = 1 / half
    m[10] = -2 / (far - near)
    m[14] = -(far + near) / (far - near)
    m[15] = 1
    return m
  }
  function lookAt(eye, at, up = [0, 1, 0]) {
    const z = unit(sub(eye, at)),
      x = unit(cross(up, z)),
      y = cross(z, x)
    return new Float32Array([
      x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
    ])
  }
  function invert(m) {
    const o = new Float32Array(16)
    const b = []
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ])
      b.push(m[i] * m[4 + j] - m[j] * m[4 + i])
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ])
      b.push(m[8 + i] * m[12 + j] - m[8 + j] * m[12 + i])
    const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6])
    o[0] = (m[5] * b[11] - m[6] * b[10] + m[7] * b[9]) * d
    o[1] = (m[2] * b[10] - m[1] * b[11] - m[3] * b[9]) * d
    o[2] = (m[13] * b[5] - m[14] * b[4] + m[15] * b[3]) * d
    o[3] = (m[10] * b[4] - m[9] * b[5] - m[11] * b[3]) * d
    o[4] = (m[6] * b[8] - m[4] * b[11] - m[7] * b[7]) * d
    o[5] = (m[0] * b[11] - m[2] * b[8] + m[3] * b[7]) * d
    o[6] = (m[14] * b[2] - m[12] * b[5] - m[15] * b[1]) * d
    o[7] = (m[8] * b[5] - m[10] * b[2] + m[11] * b[1]) * d
    o[8] = (m[4] * b[10] - m[5] * b[8] + m[7] * b[6]) * d
    o[9] = (m[1] * b[8] - m[0] * b[10] - m[3] * b[6]) * d
    o[10] = (m[12] * b[4] - m[13] * b[2] + m[15] * b[0]) * d
    o[11] = (m[9] * b[2] - m[8] * b[4] - m[11] * b[0]) * d
    o[12] = (m[5] * b[7] - m[4] * b[9] - m[6] * b[6]) * d
    o[13] = (m[0] * b[9] - m[1] * b[7] + m[2] * b[6]) * d
    o[14] = (m[13] * b[1] - m[12] * b[3] - m[14] * b[0]) * d
    o[15] = (m[8] * b[3] - m[9] * b[1] + m[10] * b[0]) * d
    return o
  }
  /** Where a point of the world is on the screen: x and y from -1 to 1, and how far away. */
  function project(m, [x, y, z]) {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w]
  }

  /** A turn around an axis, as x, y, z, w. */
  const turn = (axis, angle) => {
    const [x, y, z] = unit(axis),
      s = sin(angle / 2)
    return [x * s, y * s, z * s, cos(angle / 2)]
  }
  const spin = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]
  const rotate = (q, v) => {
    const u = [q[0], q[1], q[2]],
      t = times(cross(u, v), 2)
    return add(add(v, times(t, q[3])), cross(u, t))
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  /** For light: a color as the amount of light, not as the number on the screen. */
  const light = (hex, strength = 1) => rgb(hex).map((c) => c ** 2.2 * strength)
  const hex = (c) =>
    '#' +
    c
      .map((v) =>
        Math.round(clamp(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  const blend = (a, b, t) => hex(mix3(rgb(a), rgb(b), t))

  return {
    clamp, mix, smooth, ease, out, inOut, back, random,
    sub, add, times, dot, cross, unit, mix3, length: (a) => hypot(...a),
    multiply, perspective, orthographic, lookAt, invert, project,
    turn, spin, rotate, rgb, light, hex, blend, PI, TAU: PI * 2, sqrt,
  }
})()
