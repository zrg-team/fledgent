/** Shapes that many things are made of: walls out of bricks, round plates, rings, scaffolds and small pictures. */
Fl.shapes = (() => {
  const { turn, spin, PI, TAU, random, clamp, smooth } = Fl.math
  const C = {
    coral: '#ff7a5c', red: '#e2503f', gold: '#ffc84a', lime: '#c9f55c', mint: '#79e2c1', teal: '#2f9f97', sky: '#5bb7ff',
    blue: '#3a78d8', navy: '#25335f', violet: '#a57bff', plum: '#6a47a8', pink: '#ff8fbd', cream: '#fff1cf', white: '#ffffff',
    ink: '#2b2740', stone: '#d9cfc6', grey: '#9aa0b4', steel: '#6d7690', wood: '#b8683a', beam: '#7a4630', plank: '#e6bd82',
    warm: '#ffd766', bread: '#e6a04e',
  }
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1]
  let r = random(3)
  /** The same bricks for the same thing, on every visit. */
  const seed = (n) => (r = random(n))

  /** A wall of bricks that can be laid one after the other. */
  function bricks(m, x, y, z, w, h, d, tones, { row = 0.5, long = 1.1, look = 'plain' } = {}) {
    const rows = Math.max(1, Math.round(h / row)),
      t = h / rows
    for (let i = 0; i < rows; i++) {
      const b = y + i * t
      m.box(x, b, z, w - 0.44, t, d - 0.44, tones[0])
      const lay = (n, side, along) => {
        for (let k = 0; k < n; k++) {
          const c = tones[(k + i * 2 + (r() < 0.25 ? 1 : 0)) % tones.length],
            len = (along ? w : d - 0.6) / n,
            at = -(along ? w : d - 0.6) / 2 + (k + 0.5) * len
          if (along) m.box(x + at, b, z + (side * (d - 0.3)) / 2, len * 0.975, t * 0.965, 0.3, c, look)
          else m.box(x + (side * (w - 0.3)) / 2, b, z + at, 0.3, t * 0.965, len * 0.975, c, look)
        }
      }
      for (const s of [-1, 1]) {
        lay(Math.max(1, Math.round(w / long)), s, true)
        lay(Math.max(1, Math.round((d - 0.6) / long)), s, false)
      }
    }
  }
  /** A round plate that stands upright and looks to the front. */
  function dial(m, x, y, z, R, deep, hex, look = 'plain', more = {}) {
    const cell = more.cell ?? 0.3,
      n = Math.round((R * 2) / cell),
      s = (R * 2) / n
    for (let i = 0; i < n; i++) {
      const v = -R + (i + 0.5) * s,
        half = Math.round(Math.sqrt(Math.max(0, R * R - v * v)) / s) * s
      if (half > 0) m.box(x, y + v - s / 2, z, half * 2, s * 1.001, deep, hex, look, more)
    }
  }
  /** Boxes in a circle. `flat` lies on the ground, otherwise it stands. */
  function ring(m, x, y, z, R, n, [w, h, d], color, { flat, from = 0, to = TAU, look = 'plain', ...more } = {}) {
    for (let i = 0; i < n; i++) {
      const a = from + ((i + 0.5) / n) * (to - from),
        c = typeof color === 'function' ? color(i, a) : color
      if (flat) m.box(x + Math.cos(a) * R, y, z + Math.sin(a) * R, w, h, d, c, look, { ...more, turn: turn(Y, -a) })
      else m.box(x + Math.cos(a) * R, y + Math.sin(a) * R - h / 2, z, w, h, d, c, look, { ...more, turn: turn(Z, a) })
    }
  }
  const window_ = (m, x, y, z, w, h, side) => {
    const deep = side ? w : 0.14,
      wide = side ? 0.14 : w
    m.box(x, y - 0.1, z, wide + (side ? 0 : 0.24), h + 0.2, deep + (side ? 0.24 : 0), C.beam)
    m.box(x + (side ?? 0) * 0.06, y, z + (side ? 0 : 0.06), wide, h, deep, C.warm, 'flat', { night: 0.85, glow: 0.1 })
  }
  function awning(m, y, z, w, color, deep = 1.3) {
    const n = Math.round(w / 0.62) | 1,
      s = w / n
    for (let i = 0; i < n; i++) {
      const c = i & 1 ? C.cream : color,
        x = -w / 2 + (i + 0.5) * s
      m.box(x, y, z, s, 0.14, deep * 0.5, c)
      m.box(x, y - 0.16, z + deep * 0.42, s, 0.14, deep * 0.5, c)
      m.box(x, y - 0.5, z + deep * 0.68, s, 0.4, 0.12, c)
    }
  }
  function scaffold(m, x, y, z, w, h, color = C.beam) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(x + (a * w) / 2, y, z + (b * w) / 2, 0.24, h, 0.24, color, 'planks')
    const n = Math.round(h / 1.5),
      tilt = Math.atan2(h / n, w)
    for (let i = 0; i < n; i++)
      for (const b of [-1, 1]) {
        const c = y + ((i + 0.5) * h) / n,
          len = Math.hypot(w, h / n)
        m.box(x, c - 0.06, z + (b * w) / 2, len, 0.12, 0.12, C.wood, 'plain', { turn: turn(Z, i & 1 ? tilt : -tilt) })
        m.box(x + (b * w) / 2, c - 0.06, z, 0.12, 0.12, len, C.wood, 'plain', { turn: turn(X, i & 1 ? tilt : -tilt) })
      }
  }
  /** A figure out of a small pixel map: one letter is one color. */
  function sprite(m, rows, colors, { x = 0, y = 0, z = 0, size = 0.2, deep = 0.2, ...more }) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; ) {
        const c = row[i]
        let n = 1
        while (row[i + n] === c) n++
        if (colors[c])
          m.box(x + (i + n / 2 - row.length / 2) * size, y + (rows.length - 1 - j) * size, z, n * size, size * 1.001, deep, colors[c], 'flat', more)
        i += n
      }
    })
  }
  const bob = (t, speed, much, at = 0) => [0, Math.sin(t * speed + at) * much, 0]

  /** Digits and a few letters, three wide and five high. */
  const small = {
    0: '###|#.#|#.#|#.#|###', 1: '.#.|##.|.#.|.#.|###', 2: '###|..#|###|#..|###', 3: '###|..#|.##|..#|###', 4: '#.#|#.#|###|..#|..#',
    5: '###|#..|###|..#|###', 6: '###|#..|###|#.#|###', 7: '###|..#|..#|.#.|.#.', 8: '###|#.#|###|#.#|###', 9: '###|#.#|###|..#|###',
    A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', F: '###|#..|##.|#..|#..',
    '?': '###|..#|.#.|...|.#.', '!': '.#.|.#.|.#.|...|.#.', z: '###|..#|.#.|#..|###',
  }
  /** A word or a number out of cubes, its middle at x and its foot at y. */
  function text(m, word, x, y, z, size, hex, more = {}) {
    const wide = word.length * 4 - 1
    ;[...word].forEach((c, k) => {
      if (!small[c]) return
      small[c].split('|').forEach((row, j) =>
        [...row].forEach((dot, i) => dot === '#' && m.box(x + (k * 4 + i - wide / 2 + 0.5) * size, y + (4 - j) * size, z, size * 1.01, size * 1.01, more.deep ?? size * 0.6, hex, more.look ?? 'plain', more)),
      )
    })
  }
  /** A line of small boxes from one place to another that hangs a little, like a cable. */
  function cable(m, a, b, hex, { sag = 1, size = 0.18, step = 0.5, ...more } = {}) {
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step))
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        at = (k) => a[k] + (b[k] - a[k]) * u
      m.box(at(0), at(1) - Math.sin(u * PI) * sag, at(2), size * 1.6, size, size * 1.6, hex, 'plain', more)
    }
  }
  /** A tree of three kinds: round, a pine, or a palm. */
  function tree(m, x, y, z, { kind = 'round', size = 1, leaves = ['#57a858', '#7cc462', '#3f8f4f'], wood = '#7a4630' } = {}) {
    m.at({ x, y, z, s: size }, () => {
      if (kind === 'pine') {
        m.box(0, 0, 0, 0.36, 0.9, 0.36, wood)
        for (let i = 0; i < 4; i++) m.box(0, 0.7 + i * 0.62, 0, 1.9 - i * 0.48, 0.64, 1.9 - i * 0.48, leaves[i % leaves.length], 'leaves', { wind: 0.05 * i, turn: turn(Y, i * 0.4) })
        return
      }
      m.box(0, 0, 0, 0.34, 1.5, 0.34, wood)
      for (const [a, b, c, s, i] of [[0, 1.3, 0, 1.5, 0], [0.45, 1.7, 0.3, 1.1, 1], [-0.45, 1.8, -0.2, 1, 2], [0.05, 2.3, 0, 1, 1]]) m.box(a, b, c, s, s * 0.86, s, leaves[i % leaves.length], 'leaves', { wind: 0.12 })
    })
  }
  /** A lamp on a post. It shines when somebody has turned it on. */
  function post(t, x, z, { y = t.top(x, z), high = 2.2, color = '#ffc27a', dark = '#2b2740' } = {}) {
    const { m } = t
    m.box(x, y - 0.2, z, 0.18, high + 0.2, 0.18, dark)
    m.box(x, y + high, z, 0.44, 0.46, 0.44, C.warm, 'flat', { night: 1, air: true })
    m.box(x, y + high + 0.46, z, 0.62, 0.14, 0.62, dark)
    t.lamp(x, y + high + 0.2, z, color, 5.5, 0.7)
  }
  return { C, X, Y, Z, seed, bricks, dial, ring, window: window_, awning, scaffold, sprite, bob, text, cable, tree, post }
})()
