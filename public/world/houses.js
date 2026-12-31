/** Everything that stands in the village. Each function draws one thing with its floor at 0, 0, 0. */
Fl.houses = (() => {
  const { turn, light, PI } = Fl.math
  const ink = '#3a2b3d',
    beam = '#7a4630',
    wood = '#b8683a',
    plank = '#e6bd82',
    cream = '#fff0c4',
    warm = '#ffd766',
    stone = '#a59a9c',
    lamp = light('#ffb45c', 1.25)
  const roofs = {
    red: ['#a8402f', '#d4553a', '#f07444', '#ff9a5c'],
    green: ['#1c5a5a', '#23817a', '#2fa891', '#63d6ae'],
    purple: ['#54387c', '#7450a6', '#9a6fce', '#c9a0ee'],
    blue: ['#26487e', '#2f69b0', '#4594d8', '#86cbf0'],
    lime: ['#4f7a2c', '#78ac3a', '#a3d14c', '#d1fe69'],
    pink: ['#8f3560', '#c14c80', '#ec76a4', '#ffaecb'],
  }
  const leaves = {
    green: ['#1f5a45', '#247a50', '#3f9f4c', '#74bd4a', '#b0dc58'],
    pink: ['#a84766', '#d8628a', '#f489a8', '#ffb3c4', '#ffdbe0'],
    gold: ['#a2522c', '#cf7030', '#f09a3e', '#ffc258', '#ffe08a'],
    mint: ['#1b5a5c', '#227c74', '#37a58c', '#6fceaa', '#b2f0cc'],
  }

  /** A timber house. Returns where its smoke rises. */
  function cottage(m, { roof = 'red', shop = false, walls = cream } = {}) {
    const r = roofs[roof],
      w = 4.6,
      d = 3.8
    m.box(0, -0.6, 0, 5.1, 0.95, 4.3, stone, 'stone')
    m.box(0, 0.34, 0, w, 2.72, d, walls)
    m.box(0, 0.34, 0, w + 0.1, 0.2, d + 0.1, beam, 'planks')
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) m.box(a * 2.24, 0.34, b * 1.84, 0.3, 2.75, 0.3, beam, 'planks')
      m.box(a * 2.29, 1.98, 0, 0.12, 0.16, 3.5, beam)
      m.box(0, 1.98, a * 1.89, 4.4, 0.16, 0.12, beam)
      for (const b of [-0.95, 0.95]) {
        m.box(a * 2.32, 0.98, b, 0.12, 1.05, 0.98, beam)
        m.box(a * 2.36, 1.07, b, 0.1, 0.86, 0.78, warm, 'flat', { night: 0.85, glow: 0.1 })
        m.box(a * 2.42, 0.86, b, 0.3, 0.14, 1.1, wood, 'planks')
      }
    }
    for (const s of [-1, 1])
      for (const a of [-1, 1]) {
        if (s === 1 && shop) continue
        m.box(1.48 * a, 0.96, s * 1.93, 1.14, 1.14, 0.14, beam)
        m.box(1.48 * a, 1.05, s * 1.99, 0.94, 0.95, 0.08, warm, 'flat', { night: 0.85 })
        m.box(1.48 * a, 1.05, s * 2.02, 0.08, 0.95, 0.08, wood)
        m.box(1.48 * a, 1.48, s * 2.02, 0.94, 0.08, 0.08, wood)
        m.box(1.48 * a, 0.8, s * 2.1, 1.3, 0.24, 0.36, wood, 'planks')
        for (let i = 0; i < 4; i++)
          m.box(a * (1.02 + i * 0.3), 1.02, s * 2.12, 0.22, 0.2, 0.24, ['#ff6f61', '#fff1a9', '#ff9fc0', '#6fbf52'][i], 'leaves')
      }
    if (shop) {
      m.box(0, 0.9, 1.97, 4.1, 1.5, 0.12, warm, 'flat', { night: 0.8 })
      for (let i = -2; i <= 2; i++) if (i) m.box(i * 0.98, 0.9, 2.03, 0.1, 1.5, 0.1, beam)
      m.box(0, 0.4, 2.35, 4.4, 0.62, 0.75, wood, 'planks')
      m.box(0, 1.02, 2.35, 4.6, 0.12, 0.95, plank, 'planks')
      for (let k = -4; k <= 4; k++) {
        const c = k & 1 ? '#fff4d2' : r[2]
        m.box(k * 0.53, 2.72, 2.42, 0.53, 0.16, 1.05, c)
        m.box(k * 0.53, 2.42, 2.9, 0.53, 0.34, 0.16, c)
      }
    } else {
      m.box(0, 0.3, 1.94, 1.26, 2.12, 0.16, beam)
      m.box(0, 0.3, 2.01, 1, 1.94, 0.12, wood, 'planks')
      m.box(0, 1.46, 2.07, 0.62, 0.55, 0.08, warm, 'flat', { night: 0.85 })
      m.box(0.32, 1.12, 2.1, 0.13, 0.13, 0.12, '#ffe07c', 'plain', { glow: 0.2 })
      m.box(0, -0.3, 2.42, 1.7, 0.42, 0.9, stone, 'stone')
      m.box(0, 0.12, 2.28, 1.5, 0.2, 0.55, stone, 'stone')
    }
    m.box(0, 3.02, 0, 4.95, 0.24, 4.05, beam, 'planks')
    // The roof: small steps that get narrower, with a light edge in front.
    const steps = 14,
      rise = 2.8 / steps
    for (let i = 0; i < steps; i++) {
      const x = 2.74 - i * rise,
        y = 3.16 + i * rise
      m.box(0, y, 0, x * 2 - 0.2, rise * 1.02, 3.7, walls)
      for (const a of [-1, 1]) {
        m.box(a * x, y, 0, 0.42, rise + 0.08, 4.9, r[1 + ((i >> 1) & 1)], 'tiles')
        for (const b of [-1, 1]) m.box(a * x, y - 0.05, b * 2.5, 0.46, rise + 0.16, 0.16, r[3])
      }
    }
    m.box(0, 5.92, 0, 0.5, 0.26, 5.16, r[0], 'tiles')
    for (const b of [-1, 1]) {
      m.box(0, 3.5, b * 1.9, 0.95, 1.05, 0.14, beam)
      m.box(0, 3.6, b * 1.97, 0.7, 0.84, 0.08, warm, 'flat', { night: 0.85 })
      m.box(0, 3.6, b * 2.0, 0.09, 0.84, 0.09, wood)
    }
    m.box(1.3, 4, -0.95, 0.72, 2.3, 0.76, '#a55a45', 'stone')
    m.box(1.3, 6.3, -0.95, 0.94, 0.28, 0.98, '#d68c66', 'stone')
  }

  function windmill(m, group) {
    for (let i = 0; i < 4; i++) {
      const s = 4.7 - i * 0.48,
        y = i * 1.75
      m.box(0, y - (i ? 0 : 0.8), 0, s, 1.75 + (i ? 0 : 0.8), s, i ? cream : '#c9b8ad', i ? 'plain' : 'stone')
      m.box(0, y + 1.62, 0, s + 0.3, 0.17, s + 0.3, beam, 'planks')
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) m.box((a * s) / 2, y, (b * s) / 2, 0.24, 1.7, 0.24, beam)
        if (i) {
          m.box((a * s) / 2, y + 0.45, 0, 0.14, 0.86, 0.72, warm, 'flat', { night: 0.85 })
          m.box(a * 0.9, y + 0.45, s / 2, 0.6, 0.8, 0.14, warm, 'flat', { night: 0.85 })
        }
      }
    }
    const r = roofs.red
    for (let k = 0; k < 12; k++) m.box(0, 6.95 + 0.22 * k, 0, 4.5 - 0.37 * k, 0.23, 4.5 - 0.37 * k, r[1 + ((k >> 1) & 1)], 'tiles')
    m.box(0, 0, 2.38, 1.3, 2.2, 0.2, beam)
    m.box(0, 0, 2.46, 1.02, 1.95, 0.16, wood, 'planks')
    m.box(0, 6.15, 1.9, 0.6, 0.6, 1.5, beam)
    // Four sails, which turn as one group.
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2 + 0.4,
        t = turn([0, 0, 1], a),
        put = (u, v, w, h, d, z, hex, look) => {
          const x = Math.cos(a) * u - Math.sin(a) * v,
            y = Math.sin(a) * u + Math.cos(a) * v
          m.box(x, 6.45 + y - h / 2, z, w, h, d, hex, look, { turn: t, group })
        }
      put(0, 2.5, 0.2, 5, 0.18, 2.75, beam)
      for (let k = 0; k < 4; k++) put(0.52, 1.35 + k * 0.94, 0.86, 0.84, 0.08, 2.75, k & 1 ? '#fff6dc' : '#ffe6b0', 'planks')
    }
    m.box(0, 6.13, 2.8, 0.66, 0.66, 0.4, wood, 'plain', { group })
    return [0, 6.45, 2.75]
  }

  function pine(m, { color = 'green' } = {}) {
    const p = leaves[color]
    m.box(0, 0, 0, 0.46, 1.4, 0.46, beam)
    let y = 0.9
    // Branches in four floors, each one wide below and narrow above.
    ;[[1.42, 4], [1.16, 4], [0.86, 4], [0.54, 3]].forEach(([wide, n], floor) => {
      for (let i = 0; i < n; i++) {
        m.disc(0, y, 0, wide * (1 - i * 0.16), 0.285, p[Math.min(4, (i ? (i === n - 1 ? 3 : 2) : 1) + (floor > 2 ? 1 : 0))], 'leaves', { cell: 0.3, wind: 0.04 + y * 0.03 })
        y += 0.28
      }
    })
    m.box(0, y, 0, 0.26, 0.42, 0.26, p[4], 'leaves', { wind: 0.2 })
  }

  function tree(m, random, { color = 'green' } = {}) {
    const p = leaves[color]
    m.box(0, 0, 0, 0.5, 2.4, 0.5, beam, 'planks')
    m.box(0.42, 1.45, 0, 0.8, 0.26, 0.26, beam)
    // One big ball, four around it and one on top.
    const balls = [[0, 2.85, 0, 1.22, 1.02], [(random() - 0.5) * 0.5, 3.6, (random() - 0.5) * 0.5, 0.86, 0.72]],
      a = random() * 6
    for (let i = 0; i < 4; i++) {
      const s = 0.74 + random() * 0.3
      balls.push([Math.cos(a + i * 1.57) * 0.86, 2.45 + random() * 0.55, Math.sin(a + i * 1.57) * 0.86, s, s * 0.9])
    }
    foliage(m, balls, p, 1.55, 2.7, a, { wind: 0.15 })
    for (let i = 0; i < 9; i++) {
      // Loose leaves, so that it does not look like a stone.
      const [x, y, z, s, up] = balls[i % balls.length],
        b = random() * 6.28,
        h = random() * 1.5 - 0.3
      m.box(x + Math.cos(b) * Math.cos(h) * s, y + Math.sin(h) * up - 0.12, z + Math.sin(b) * Math.cos(h) * s, 0.3, 0.26, 0.3, p[random() < 0.5 ? 3 : 4], 'leaves', { wind: 0.3 })
    }
  }
  /** Leaves get lighter from the bottom to the top, with soft spots. */
  function foliage(m, balls, p, low, high, seed, more) {
    m.blob(
      balls,
      (x, y, z) => p[Math.max(0, Math.min(4, Math.round(0.55 + ((y - low) / high) * 3.7 + Math.sin(x * 2.3 + seed) * Math.cos(z * 2.6 - seed) * 0.75)))],
      'leaves',
      more,
    )
  }

  function bush(m, random, color = 'green') {
    const p = leaves[color],
      balls = Array.from({ length: 3 }, (_, i) => [(random() - 0.5) * 0.66, 0.2 + i * 0.1, (random() - 0.5) * 0.66, 0.38 + random() * 0.18, 0.36 + random() * 0.14])
    foliage(m, balls, p, -0.1, 0.95, random() * 6, { cell: 0.22, wind: 0.12 })
  }

  /** Returns its light, for the volume. */
  function lantern(m) {
    m.box(0, 0, 0, 0.5, 0.24, 0.5, stone, 'stone')
    m.box(0, 0, 0, 0.18, 1.75, 0.18, ink)
    m.box(0, 1.62, 0, 0.44, 0.08, 0.44, ink)
    m.box(0, 1.7, 0, 0.4, 0.52, 0.4, '#ffc861', 'flat', { night: 1, air: true })
    m.box(0, 2.2, 0, 0.62, 0.14, 0.62, ink)
    m.box(0, 2.34, 0, 0.3, 0.14, 0.3, beam)
  }

  function fence(m, n) {
    for (let i = 0; i <= n; i++) {
      m.box(i, 0, 0, 0.18, 0.78, 0.18, beam)
      m.box(i, 0.76, 0, 0.24, 0.08, 0.24, plank)
      if (i < n) for (const y of [0.24, 0.54]) m.box(i + 0.5, y, 0, 1, 0.13, 0.1, wood)
    }
  }

  function crate(m, s = 1, hex = wood) {
    m.box(0, 0, 0, 0.8 * s, 0.76 * s, 0.8 * s, hex, 'planks')
    m.box(0, 0.68 * s, 0, 0.88 * s, 0.12 * s, 0.88 * s, plank)
    m.box(0, 0, 0, 0.88 * s, 0.12 * s, 0.88 * s, plank)
  }

  function barrel(m, hex = '#a55b34') {
    m.box(0, 0, 0, 0.6, 0.86, 0.42, hex, 'planks')
    m.box(0, 0, 0, 0.42, 0.86, 0.6, hex, 'planks')
    for (const y of [0.12, 0.62]) {
      m.box(0, y, 0, 0.64, 0.1, 0.46, ink)
      m.box(0, y, 0, 0.46, 0.1, 0.64, ink)
    }
  }

  function flowers(m, random, n = 3) {
    for (let i = 0; i < n; i++) {
      const x = (random() - 0.5) * 0.8,
        z = (random() - 0.5) * 0.8,
        h = 0.2 + random() * 0.22
      m.box(x, 0, z, 0.08, h, 0.08, '#4f9c45', 'flat', { wind: 0.5 })
      m.box(x, h, z, 0.21, 0.16, 0.21, random.pick(['#ff7a68', '#ffd0ee', '#ffe27a', '#ffffff', '#c7a4ff']), 'flat', { wind: 0.5 })
    }
  }

  function stall(m, color, goods) {
    for (const a of [-1.15, 1.15]) for (const b of [-0.7, 0.7]) m.box(a, 0, b, 0.14, 2.15 - (b > 0 ? 0.3 : 0), 0.14, wood)
    m.box(0, 0, 0.35, 2.5, 0.82, 0.9, wood, 'planks')
    m.box(0, 0.82, 0.35, 2.7, 0.1, 1.05, plank, 'planks')
    for (let i = 0; i < 6; i++) {
      const c = i & 1 ? '#fff4d8' : color
      m.box(-1.125 + i * 0.45, 2.02, -0.2, 0.45, 0.14, 1.3, c)
      m.box(-1.125 + i * 0.45, 1.84, 0.75, 0.45, 0.14, 0.75, c)
      m.box(-1.125 + i * 0.45, 1.6, 1.12, 0.45, 0.26, 0.1, c)
    }
    goods.forEach((c, i) => m.box(-1 + i * 0.5, 0.92, 0.35, 0.36, 0.28, 0.6, c, 'leaves'))
  }

  /** An airship. Its group moves; `sign` is the color of the harness that it brings. */
  function airship(m, colors, group) {
    const [dark, main, bright] = colors
    m.at({ group }, () => {
      // The hull is a long egg out of slices, with three light rings.
      const cell = 0.38
      for (let x = -3.99; x < 4; x += cell) {
        const s = Math.sqrt(1 - (x / 4.1) ** 2),
          ring = [-2.28, 0, 2.28].some((v) => Math.abs(x - v) < 0.1)
        for (let y = -1.71; y < 1.72; y += cell) {
          const left = (1.86 * s) ** 2 - y * y
          if (left <= 0.02) continue
          const wide = Math.max(1, Math.round((Math.sqrt(left) * 2) / cell)) * cell
          m.box(x, 3.72 + y, 0, cell * 1.002, cell * 1.002, wide + (ring ? 0.12 : 0), ring ? '#fff2d2' : y < -0.7 ? dark : y < 0.6 ? main : bright)
        }
      }
      m.box(-4.1, 3.2, 0, 1.3, 1.3, 0.24, bright)
      m.box(-4.1, 2.3, 0, 1.3, 0.8, 0.24, dark)
      m.box(-4.1, 3.7, 0, 1.3, 0.24, 2.4, bright)
      m.box(0, 0.2, 0, 3.2, 0.9, 1.3, wood, 'planks')
      m.box(0, 0.05, 0, 2.6, 0.2, 1, beam, 'planks')
      m.box(0, 1.1, 0, 3.4, 0.14, 1.5, plank)
      for (const x of [-1, 0, 1]) for (const z of [-1, 1]) m.box(x, 0.45, z * 0.66, 0.5, 0.42, 0.08, warm, 'flat', { night: 0.9, glow: 0.12 })
      for (const x of [-1.3, 1.3]) for (const z of [-0.6, 0.6]) m.box(x, 1.2, z, 0.08, 1, 0.08, ink)
      m.box(1.9, 0.45, 0, 0.3, 0.3, 0.3, '#ffe07c', 'flat', { night: 1 })
    })
  }

  function balloon(m, colors, group) {
    m.at({ group }, () => {
      const [a, b] = colors
      const cell = 0.36
      m.ball(0, 4.9, 0, 2.5, a, 'plain', { cell, paint: (x, y, z) => (((Math.atan2(z, x) + PI) / (PI / 4)) & 1 ? a : b) })
      m.disc(0, 2, 0, 1.2, 0.5, b, 'plain', { cell })
      for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) m.box(x, 0.8, z, 0.07, 1.4, 0.07, beam)
      m.box(0, 0, 0, 1.3, 0.8, 1.3, wood, 'planks')
      m.box(0, 0.76, 0, 1.44, 0.14, 1.44, plank)
      m.box(0, 1.5, 0, 0.4, 0.3, 0.4, '#ffb347', 'flat', { glow: 0.7 })
    })
  }

  return {
    cottage, windmill, pine, tree, bush, lantern, fence, crate, barrel, flowers, stall, airship, balloon, lamp,
    colors: { ink, beam, wood, plank, cream, warm, stone, roofs, leaves },
  }
})()
