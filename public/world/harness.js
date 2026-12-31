/** Islands and airships around the village: each belongs to a harness, and there is always room for one more. */
Fl.harness = (() => {
  const { random, mix, TAU, PI, turn, smooth } = Fl.math
  const H = Fl.houses,
    C = H.colors
  const ISLETS = 16, // first group of the islands
    SHIPS = 31,
    BALLOONS = 37
  const grounds = [
    ['#ffb08a', '#f7a07a', '#ffc09c'],
    ['#a9dc58', '#9bd04c', '#b9e76a'],
    ['#b9a2f0', '#ab92e6', '#c8b4f8'],
    ['#8cc447', '#a5d755', '#7fb63f'],
    ['#f3dca2', '#ead090', '#f9e7b8'],
    ['#7fd0ae', '#68c096', '#93dcc0'],
    ['#eef7ff', '#e0eefb', '#ffffff'],
  ]
  /** What stands on an island. */
  const things = [
    // a workshop with a tall chimney
    (m, c) => {
      m.at({ s: 0.62 }, () => H.cottage(m, { roof: 'red' }))
      m.box(2.3, 0, -0.8, 0.8, 5.2, 0.8, '#a55a45', 'stone')
      m.box(2.3, 5.2, -0.8, 1, 0.3, 1, c)
    },
    // a round tower with a screen
    (m, c) => {
      for (let i = 0; i < 8; i++) m.disc(0, i * 0.6, 0, 1.3 - i * 0.05, 0.6, i & 1 ? '#3b4a6b' : '#46587e', 'stone')
      m.disc(0, 4.8, 0, 1.6, 0.4, c)
      m.box(0, 2.4, 1.24, 1.5, 1.1, 0.12, '#122a22', 'screen')
      for (let i = 0; i < 4; i++) m.disc(0, 5.2 + i * 0.4, 0, 1.3 - i * 0.34, 0.4, i & 1 ? '#7fae34' : c)
    },
    // two frames, one inside the other
    (m, c) => {
      for (const [w, h, z, hex] of [[4, 4.6, 0, '#5d4a8c'], [2.2, 2.6, 0.6, c]]) {
        for (const a of [-1, 1]) m.box((a * w) / 2, 0.3, z, 0.6, h, 0.9, hex)
        m.box(0, 0.3, z, w, 0.6, 0.9, hex)
        m.box(0, h - 0.1, z, w + 0.6, 0.6, 0.9, hex)
      }
      m.box(0, 1, -0.3, 1.6, 2, 0.2, C.warm, 'flat', { night: 0.8, glow: 0.12 })
    },
    // a lighthouse
    (m, c) => {
      for (let i = 0; i < 8; i++) m.disc(0, i * 0.7, 0, 1.15 - i * 0.07, 0.7, i & 1 ? '#fff6e6' : c)
      m.disc(0, 5.6, 0, 1, 0.24, C.ink)
      m.disc(0, 5.84, 0, 0.6, 0.8, C.warm, 'flat', { night: 1, glow: 0.3 })
      for (let i = 0; i < 3; i++) m.disc(0, 6.64 + i * 0.3, 0, 0.9 - i * 0.28, 0.3, c)
    },
    // a tent
    (m, c) => {
      for (let i = 0; i < 8; i++) m.box(0, i * 0.4, 0, 4 - i * 0.48, 0.42, 3.2, i & 1 ? '#fff2dc' : c)
      m.box(0, 0, 1.62, 1, 1.7, 0.1, C.ink)
      m.box(0, 3.2, 0, 0.1, 1.2, 0.1, C.beam)
      m.box(0.4, 3.9, 0, 0.8, 0.5, 0.08, c, 'plain', { wind: 0.4 })
      m.box(2.1, 0, 1.5, 0.7, 0.34, 0.7, C.stone, 'stone')
      m.box(2.1, 0.3, 1.5, 0.4, 0.44, 0.4, '#ff9c42', 'flat', { glow: 0.9 })
    },
    // a mushroom house
    (m, c) => {
      for (let i = 0; i < 5; i++) m.disc(0, i * 0.5, 0, 1.1, 0.5, i & 1 ? '#fff1d6' : '#ffe6c0')
      for (let i = 0; i < 6; i++) m.disc(0, 2.5 + i * 0.44, 0, [2.5, 2.6, 2.4, 2, 1.4, 0.8][i], 0.45, i & 1 ? c : Fl.math.blend(c, '#ffffff', 0.12))
      for (const [x, y, z] of [[1.1, 3.2, 2.2], [-1.2, 3.4, 2], [0.2, 4.4, 1.5], [2.2, 3.4, 0.4]]) m.box(x, y, z, 0.5, 0.5, 0.4, '#ffffff')
      m.box(0, 0, 1.12, 0.7, 1.4, 0.1, C.wood, 'planks')
      m.box(0.7, 1.2, 1.02, 0.4, 0.5, 0.1, C.warm, 'flat', { night: 0.9 })
    },
    // a dish that listens
    (m, c) => {
      m.box(0, 0, 0, 1.8, 1.4, 1.8, '#8d97b5', 'stone')
      m.box(0, 1.4, 0, 0.5, 1.6, 0.5, C.ink)
      const t = turn([1, 0, 0], -0.7)
      for (const [w, h, z] of [[3.6, 2.4, 0], [2.4, 3.6, 0], [3.1, 3.1, -0.16]]) m.box(0, 3.4 - h / 2 + z, z, w, h, 0.24, '#eef2fb', 'plain', { turn: t })
      m.box(0, 3.7, 0.9, 0.2, 1.5, 0.2, C.ink, 'plain', { turn: turn([1, 0, 0], 0.87) })
      m.box(0, 4.3, 1.4, 0.4, 0.4, 0.4, c, 'flat', { glow: 0.8 })
      m.box(1.7, 0, 1.2, 0.9, 1.2, 0.9, c)
    },
    // crystals
    (m, c) => {
      for (const [x, z, h, s, a] of [[0, 0, 4.4, 1.2, 0.1], [1.3, 0.5, 2.8, 0.9, -0.3], [-1.2, 0.4, 3.2, 0.9, 0.3], [0.3, 1.4, 1.8, 0.7, -0.15], [-0.7, -1.1, 2.4, 0.8, 0.2]])
        m.box(x, -0.2, z, s, h, s, Fl.math.blend(c, '#ffffff', a + 0.3), 'plain', { turn: turn([0.4, 1, 1], a), glow: 0.16, shine: 1 })
    },
    // a small ship that landed here
    (m, c) => {
      for (let i = 0; i < 4; i++) m.box(0, i * 0.4, 0, 3 + i * 0.6, 0.42, 1.2 + i * 0.3, i === 3 ? c : C.wood, 'planks')
      m.box(0.2, 1.6, 0, 0.2, 4.2, 0.2, C.beam)
      for (let i = 0; i < 6; i++) m.box(0.2, 2 + i * 0.5, 0.1, 2.8 - Math.abs(i - 1.5) * 0.36, 0.5, 0.12, i & 1 ? '#fff4dd' : c, 'plain', { wind: 0.2 })
      m.box(-1.2, 1.6, 0, 1, 0.9, 0.9, '#ffe6c0')
    },
    // a big teapot
    (m, c) => {
      for (let i = 0; i < 6; i++) m.disc(0, i * 0.46, 0, [1.4, 1.8, 2, 2, 1.7, 1.2][i], 0.47, i & 1 ? c : Fl.math.blend(c, '#ffffff', 0.18))
      m.disc(0, 2.76, 0, 0.8, 0.3, '#fff4dd')
      m.box(0, 3.06, 0, 0.5, 0.5, 0.5, '#ffe07c')
      for (let i = 0; i < 4; i++) m.box(2 + i * 0.34, 0.9 + i * 0.4, 0, 0.6, 0.6, 0.5, c)
      for (const [x, y, w, h] of [[-2.3, 2, 0.9, 0.36], [-2.7, 1, 0.36, 1.2], [-2.3, 0.7, 0.9, 0.36]]) m.box(x, y, 0, w, h, 0.4, c)
    },
  ]
  // Where they stop around the village, and how far away they begin. x, y, z.
  const places = [
    [-41, -2, -13], [37, 1, -27], [-22, 3, -45], [45, -4, 3], [-46, 4, -31], [19, 5, -46], [-1, 8, -56],
    [53, 5, -16], [-37, -7, 17], [40, -9, 21], [36, 10, -46], [-39, 11, -53], [59, -2, -36], [-59, -3, -9], [-20, -15, 36],
  ]

  function make(seed = 12) {
    const r = random(seed),
      m = Fl.boxes.model(),
      signs = Fl.signs
    const islets = places.map((at, i) => {
      const sign = i < 3 ? i : 3 + ((i - 3) % signs.free.length),
        s = signs.all[sign],
        ground = grounds[i < 3 ? i : 3 + (i % 4)]
      const R = i < 3 ? 4.4 : 3.3 + r() * 0.9
      m.at({ group: ISLETS + i }, () => {
        m.disc(0, -1, 0, R, 1, r.pick(ground), 'grass', { cell: 0.4 })
        m.disc(0.2, -1.01, 0.2, R * 0.72, 1.02, r.pick(ground), 'grass', { cell: 0.4 })
        for (let k = 0; k < 5; k++) m.disc((r() - 0.5) * 0.8, -1.9 - k * 1.1, (r() - 0.5) * 0.8, R * (0.92 - k * 0.19), 1.2, r.pick(['#5d5566', '#6d6070', '#57506a', '#66596b']), 'rock', { cell: 0.5 })
        m.at({ x: -0.4, z: -0.5, angle: i < 3 ? 0 : (r() - 0.5) * 0.8 }, () => things[i < 3 ? i : 3 + ((i - 3) % (things.length - 3))](m, s.color))
        for (let k = 0; k < 3; k++) {
          const a = r() * TAU,
            d = R * 0.74
          if (Math.sin(a) > 0.2 && Math.abs(Math.cos(a)) < 0.5) continue
          m.at({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.42 + r() * 0.2 }, () => (k ? H.bush(m, r, 'mint') : H.pine(m, { color: r() < 0.5 ? 'green' : 'mint' })))
        }
        // The post for its sign.
        m.box(R * 0.58, 0, R * 0.46, 0.2, 2.7, 0.2, C.beam)
      })
      return { at, R, sign, group: ISLETS + i, name: s.name, color: s.color, post: [R * 0.58, 3.5, R * 0.46], phase: r() * TAU, tilt: (r() - 0.5) * 0.5, now: at }
    })

    const looks = [
      ['#c85a3c', '#ff9a72', '#ffc3a6'],
      ['#6d9a2c', '#a9dc48', '#d8ff86'],
      ['#7a58c4', '#b796f7', '#dcc8ff'],
      ['#c98f2a', '#ffd45c', '#ffeaa6'],
      ['#2f78b8', '#5bb7ff', '#b3deff'],
      ['#c2557c', '#ff9fbf', '#ffd0e0'],
    ]
    const ships = looks.map((c, i) => {
      H.airship(m, c, SHIPS + i)
      return { group: SHIPS + i, sign: i < 3 ? i : i === 3 ? 4 : i === 4 ? 6 : 7, a: (i / looks.length) * TAU + 0.6, R: 33 + (i % 3) * 7, y: 14 + ((i * 5) % 9), speed: 0.028 + (i % 3) * 0.006, now: [0, 0, 0], size: 0.95 }
    })
    const balloons = [
      ['#ff7a5c', '#fff1cf'],
      ['#79e2c1', '#ffffff'],
      ['#a57bff', '#ffd766'],
    ].map((c, i) => {
      H.balloon(m, c, BALLOONS + i)
      return { group: BALLOONS + i, at: [[-34, 9, -30], [31, 15, -30], [6, 18, -40]][i], phase: i * 2.1 }
    })

    /**
     * `join` brings the islands from far away to the village, `help` brings the airships to the building site.
     */
    function move(R, t, { join = 1, help = 0, show = 1 } = {}) {
      const site = Fl.land.site
      islets.forEach((p, i) => {
        const j = smooth(0, 1, Math.min(1, Math.max(0, join * 1.5 - (i % 5) * 0.12))),
          far = mix(1.75, 1, j)
        p.now = [p.at[0] * far, p.at[1] * mix(1.6, 1, j) + Math.sin(t * 0.5 + p.phase) * 0.6 - (1 - j) * 4, p.at[2] * mix(1.6, 1, j)]
        p.join = j
        R.group(p.group, { move: p.now, size: show, turn: turn([0, 1, 0], p.tilt + Math.sin(t * 0.2 + p.phase) * 0.05) })
      })
      ships.forEach((s, i) => {
        const a = s.a + t * s.speed,
          h = smooth(0, 1, Math.min(1, Math.max(0, help * 1.6 - i * 0.12)))
        // Their round is behind the village, so they never fly through the picture of the project.
        const wide = s.R * 1.3,
          round = [Math.cos(a) * wide, s.y + 1 + Math.sin(t * 0.4 + i) * 0.8, -28 + Math.sin(a) * 14]
        // Behind and beside the building site, so that they never stand in front of it.
        const w = i / (ships.length - 1),
          stay = [site.x - 23 + w * 44 + Math.sin(t * 0.3 + i) * 0.8, 12.5 + [0, 4.5, 8, 7, 4, 0.5][i] + Math.sin(t * 0.8 + i) * 0.35, site.z - 7 - Math.sin(w * PI) * 10]
        const next = round.map((v, k) => mix(v, stay[k], h))
        s.now = next
        s.help = h
        R.group(s.group, { move: next, size: s.size * show, turn: turn([0, 1, 0], Math.atan2(-Math.cos(a) * 14, -Math.sin(a) * wide) + h * 0.4), glow: 1 })
      })
      balloons.forEach((b, i) => {
        R.group(b.group, { move: [b.at[0] + Math.sin(t * 0.13 + b.phase) * 4, b.at[1] + Math.sin(t * 0.32 + b.phase) * 1.4, b.at[2]], size: show * 0.95, turn: turn([0, 1, 0], t * 0.05 + i) })
      })
    }
    return { list: m.list, islets, ships, balloons, move }
  }
  return { make }
})()
