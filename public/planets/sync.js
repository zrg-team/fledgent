/**
 * "Who is right?" Two harnesses build one bridge, each by the rules in a file of its own. The halves do not meet. When
 * everybody knows the same, they do, and something rolls over it.
 */
Fl.plans = []
Fl.plans.push({
  id: 'sync',
  face: 0.4,
  seed: 11,
  air: '#63e6d6',
  heart: [0, 13.4, 1],
  // Where Fledgent comes down, and with what.
  help: { x: 7.5, z: 7.0, tool: 'rules' },
  // A canyon goes through it from behind to the front.
  dig: (x, y, z) => y > 5.6 && Math.abs(x - Math.sin(z * 0.28) * 0.9) < 3.3 + Math.max(0, Math.abs(z) - 6) * 0.16,
  paint(t) {
    const soft = Fl.planet.hills(11),
      layers = ['#c9744d', '#e0a46a', '#b45c44', '#d98a55', '#f0c48a', '#a8503f']
    return (x, y, z, up) => {
      const n = soft(x * 0.17, y * 0.17, z * 0.17),
        canyon = Math.abs(x - Math.sin(z * 0.28) * 0.9) < 4.3 && y > 5
      if (up && y > 7.6) return soft(x * 0.5, 3, z * 0.5) > 0.56 ? '#3fb39f' : '#35a08f'
      if (!canyon && n > 0.54) return soft(x * 0.4, y * 0.4, z * 0.4) > 0.5 ? '#2f9a8c' : '#3aa79b'
      // The walls show how old the planet is.
      return layers[(Math.floor(y * 0.62 + n * 3.4) + 60) % layers.length]
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, TAU } = Fl.math,
      { C, Y, Z, dial, text, cable, tree, post } = Fl.shapes
    const CLAUDE = '#ff8a62',
      CODEX = '#b9ea4e'

    // ---- The river, and how it falls into space ----------------------------------------------------------------------
    const bend = (z) => Math.sin(z * 0.28) * 0.9
    for (let z = -9.6; z < 9.9; z += 0.8) m.box(bend(z), 5.6, z + 0.4, 7.4, 0.9, 0.82, '#2fb7c9', 'water', { shine: Math.abs(z) > 8.6 ? 0.9 : 0.3 })
    for (let y = 5.9; y > -7; y -= 0.8) {
      // It hangs in front of the widest place above and below it.
      const out = (v) => (1 - (Math.abs(v) / 12) ** (v > 0 ? 2.7 : 2.05)) ** (1 / 2.3) * 12,
        wide = 4.6 - (5.9 - y) * 0.12
      m.box(bend(9.6) + Math.sin(y) * 0.12, y - 0.4, Math.max(out(y), out(y - 0.9), 10.2) + 0.35, wide, 0.84, 0.9, '#54cfe0', 'fall', { air: true })
    }

    // ---- The bridge ----------------------------------------------------------------------------------------------------
    const DECK = 13.3
    // On the way from the ground to the bridge, on both sides.
    for (const s of [-1, 1]) {
      const edge = s < 0 ? CLAUDE : CODEX
      for (let i = 0; i < 4; i++) m.box(s * (5.2 + i * 0.9), 11, 0, 0.9, DECK - 11 - i * 0.44, 3.5, i & 1 ? '#d6ccc4' : '#c9beb8', 'stone')
      // Its gates.
      for (const z of [-1.9, 1.9]) {
        m.box(s * 4.9, 10.8, z, 1.1, 5.9, 0.9, '#d9cfc6', 'stone')
        m.box(s * 4.9, 16.7, z, 1.4, 0.36, 1.2, '#efe6da', 'stone')
        m.box(s * 4.9, 17.06, z, 0.8, 0.5, 0.7, edge)
        m.box(s * 4.9, 15.1, z + Math.sign(z) * 0.5, 0.4, 0.56, 0.3, C.warm, 'flat', { night: 1, air: true })
        lamp(s * 4.9, 15.3, z + Math.sign(z) * 1.3, '#ffb766', 7, 0.55)
      }
      m.box(s * 4.9, 16.9, 0, 0.5, 0.4, 3, edge)
      t.cold.length || t.alarm(s * 2.6, 14, 2, '#8fa8ff', 5, 0.3)
    }
    /** One half each. Before, they are not at the same height, and not even in the same line. */
    const half = (s) => {
      const edge = s < 0 ? CLAUDE : CODEX,
        light = s < 0 ? '#ffb08e' : '#d6f58a'
      // The arch out of single stones.
      for (let i = 0; i < 7; i++) {
        const a = ((i + 0.5) / 7) * (PI / 2),
          x = Math.sin(a) * 4.1,
          y = 8.2 + Math.cos(a) * 4.2
        m.box(s * x, y - 0.5, 0, 1.06, 1, 3, i & 1 ? '#d9cfc6' : '#cbbfba', 'stone', { turn: turn(Z, -s * a) })
      }
      for (let i = 0; i < 4; i++) {
        const x = 0.55 + i * 1.02,
          foot = 8.6 + Math.sqrt(Math.max(0, 1 - (x / 4.4) ** 2)) * 4.2
        m.box(s * x, foot, 0, 1.03, DECK - foot + 0.1, 2.8, i & 1 ? '#e6ddd2' : '#dcd2c8', 'stone')
        m.box(s * x, DECK, 0, 1, 0.3, 3.7, i & 1 ? '#efe6da' : '#e4dacf', 'planks')
        for (const z of [-1.75, 1.75]) {
          m.box(s * x, DECK + 0.3, z, 0.22, 0.8, 0.22, edge)
          m.box(s * x, DECK + 1.02, z, 1.03, 0.2, 0.26, light)
        }
        // Rails for what rolls over it.
        for (const z of [-0.55, 0.55]) m.box(s * x, DECK + 0.3, z, 1.03, 0.1, 0.12, '#5b5f77', 'flat')
      }
    }
    t.comes(() => half(-1), (b) => (b.x > -1.1 && b.y > 12 ? [b.x - 5.6 + r() * 2.2, top(-6, 5) + b.h / 2, 4.2 + r() * 2.4] : [b.x - 0.3, b.y + 2.1, b.z - 0.7]), { needs: 5 })
    t.comes(() => half(1), (b) => (b.x < 1.1 && b.y > 12 ? [b.x + 5 + r() * 2.4, top(6, 5) + b.h / 2, 4 + r() * 2.4] : [b.x + 0.5, b.y - 1.5, b.z + 1.5]), { needs: 5 })
    // Somebody has put something below, so that it holds until tomorrow.
    t.was((o) => {
      for (const x of [-4, -2.6, -1.4]) o.box(x, 5.8, -0.9, 0.3, 7.4 + (x + 4) * 0.5, 0.3, '#a5673f', 'planks', { turn: turn(Z, (x + 2.6) * 0.1) })
      for (const y of [7.6, 10]) o.box(-2.6, y, -0.9, 3.6, 0.24, 0.3, '#8c5534', 'planks', { turn: turn(Z, 0.08) })
      o.box(-5.1, 14.5, -0.6, 2.4, 0.2, 2.6, '#a5673f', 'planks', { turn: turn(Z, -0.5) })
      o.box(5.3, 12.6, 1, 2.2, 0.2, 2.6, '#a5673f', 'planks', { turn: turn(Z, 0.42) })
    })

    // ---- Two files with rules ------------------------------------------------------------------------------------------
    /** A stone with lines on it. What they say is not the same. */
    const tablet = (x, z, angle, edge) => {
      const y = top(x, z)
      m.at({ x, y, z, angle }, () => {
        m.box(0, -0.4, 0, 3.5, 0.9, 1.3, '#8d86a3', 'stone')
        m.box(0, 0.5, 0, 3, 4.1, 0.6, '#2c3350')
        m.box(0, 4.5, 0, 3.3, 0.36, 0.86, edge)
        m.box(0, 3.66, 0.34, 2.4, 0.5, 0.1, edge, 'flat', { glow: 0.16 })
      })
      return y
    }
    const lines = (pen, x, z, angle, list, hex, glow) =>
      pen.at({ x, y: top(x, z), z, angle }, () => list.forEach(([from, long], i) => pen.box(-1.15 + from + long / 2, 3.02 - i * 0.56, 0.36, long, 0.26, 0.14, hex, 'flat', { glow })))
    const LEFT = [-7.3, 4.4, 0.42],
      RIGHT = [7.3, 4.2, -0.42]
    tablet(...LEFT, CLAUDE)
    tablet(...RIGHT, CODEX)
    // One of them indents a lot, the other one hardly.
    t.was((o) => {
      lines(o, ...LEFT, [[0, 1.5], [0.9, 1.2], [0.9, 1.4], [0, 2.1], [0.9, 1]], '#ffb59a', 0.2)
      lines(o, ...RIGHT, [[0, 2.2], [0.3, 0.8], [0.3, 1.9], [0.3, 1.1], [0, 1.6]], '#d3f487', 0.2)
    })
    t.grows(() => {
      for (const at of [LEFT, RIGHT]) lines(m, ...at, [[0, 1.8], [0.5, 1.6], [0.5, 1.2], [0, 2.2], [0.5, 1.5]], '#8ff0d2', 0.42)
      for (const [x, z, a] of [LEFT, RIGHT])
        m.at({ x, y: top(x, z) + 5.1, z, angle: a }, () => ['......##', '.....###', '##..###.', '######..', '.####...', '..##....'].forEach((row, j) => [...row].forEach((c, i) => c === '#' && m.box((i - 3.5) * 0.24, (5 - j) * 0.24, 0, 0.25, 0.25, 0.3, C.lime, 'flat', { glow: 0.5 }))))
    })

    // ---- A machine that only one of them has ---------------------------------------------------------------------------
    const crane = (x, z, g, tone) => {
      const y = top(x, z)
      m.box(x, y - 0.5, z, 1.7, 0.9, 1.7, '#8d86a3', 'stone')
      for (let i = 0; i < 9; i++) {
        for (const [a, b] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) m.box(x + a, y + 0.4 + i * 0.78, z + b, 0.16, 0.79, 0.16, tone)
        m.box(x, y + 0.4 + i * 0.78, z, 0.8, 0.12, 0.8, tone)
      }
      m.at({ x, y: y + 7.5, z, group: g }, () => {
        m.box(0, 0, 0, 1.1, 1, 1.1, tone)
        m.box(0.3, 0.16, 0.56, 0.5, 0.5, 0.12, '#bfe9ff', 'flat', { glow: 0.2 })
        for (let i = 0; i < 9; i++) m.box(0.9 + i * 0.66, 0.62 + (i & 1) * 0.1, 0, 0.67, 0.22, 0.3, i & 1 ? tone : '#fff1cf')
        for (let i = 0; i < 3; i++) m.box(-0.9 - i * 0.66, 0.62, 0, 0.67, 0.22, 0.3, tone)
        m.box(-2.6, 0, 0, 0.9, 0.9, 0.9, '#5d6480')
        m.box(5.2, -2.3, 0, 0.07, 2.9, 0.07, '#e9e4f0')
        m.box(5.2, -2.9, 0, 0.8, 0.66, 0.8, C.gold)
        m.box(0, 1, 0, 0.3, 0.9, 0.3, tone)
        m.box(0, 1.9, 0, 0.34, 0.3, 0.34, '#ff5a4a', 'flat', { glow: 0.5 })
      })
    }
    crane(-7.1, -4.3, 16, '#ffc84a')
    t.grows(() => crane(7.1, -4.5, 17, '#ffc84a'), 7)

    // ---- From here everybody hears what is new. Before, only one side does ---------------------------------------------
    const SX = -4.7,
      SZ = -7.3,
      sy = top(SX, SZ)
    m.box(SX, sy - 0.4, SZ, 2.4, 0.8, 2, '#8d86a3', 'stone')
    m.box(SX, sy + 0.4, SZ, 1.9, 4.4, 1.5, '#262c44')
    for (let i = 0; i < 5; i++) {
      m.box(SX, sy + 0.7 + i * 0.8, SZ + 0.78, 1.6, 0.56, 0.1, '#3d4666')
      m.box(SX - 0.5, sy + 0.86 + i * 0.8, SZ + 0.86, 0.5, 0.22, 0.06, '#79e2c1', 'screen')
      m.box(SX + 0.45, sy + 0.9 + i * 0.8, SZ + 0.86, 0.16, 0.16, 0.06, i === 2 ? '#ffb45c' : '#c9f55c', 'flat', { glow: 0.5 })
    }
    cable(m, [SX - 0.4, sy + 4.9, SZ], [-7.1, top(-7.1, -4.3) + 8, -4.3], '#79e2c1', { sag: 0.5, glow: 0.3, air: true })
    t.grows(() => cable(m, [SX + 0.6, sy + 4.9, SZ], [7.1, top(7.1, -4.5) + 8, -4.5], '#79e2c1', { sag: 1.4, glow: 0.3, air: true }), 8)
    // Before, this cable ends in the river.
    t.was((o) => cable(o, [SX + 0.6, sy + 4.9, SZ], [1.6, 7.2, -5.4], '#6d7690', { sag: 0.8, air: true }))

    // ---- What rolls over the bridge --------------------------------------------------------------------------------------
    m.at({ x: -6.9, y: DECK + 0.34, z: 0, group: 18 }, () => {
      for (const [x, c] of [[0, '#ff7a5c'], [-2.3, '#5bb7ff']]) {
        m.box(x, 0.16, 0, 1.9, 0.5, 1.3, c)
        m.box(x, 0.66, 0, 1.9, 0.56, 1.24, '#fff1cf')
        for (const a of [-0.55, 0, 0.55]) for (const z of [-0.64, 0.64]) m.box(x + a, 0.74, z, 0.38, 0.36, 0.06, C.warm, 'flat', { night: 0.95 })
        m.box(x, 1.22, 0, 2.1, 0.2, 1.46, c)
        for (const a of [-0.6, 0.6]) m.box(x + a, 0, 0, 0.34, 0.3, 1.1, '#2b2740')
      }
      m.box(-1.15, 0.3, 0, 0.5, 0.14, 0.2, '#2b2740')
      m.box(1, 0.4, 0, 0.14, 0.26, 0.5, '#fff6cf', 'flat', { night: 1 })
    })

    // ---- All around ----------------------------------------------------------------------------------------------------
    for (const [x, z, s, kind] of [[-9, -1.6, 0.9, 'pine'], [-8.6, 0.8, 0.7, 'pine'], [9.2, -0.6, 1, 'pine'], [8.8, 1.6, 0.72, 'pine'], [-5.6, 7.4, 0.7, 'round'], [5.4, 7.8, 0.8, 'round'], [3.4, -8.4, 0.9, 'pine'], [5.2, -7.6, 0.7, 'pine'], [-8.4, -6.2, 0.8, 'pine']])
      tree(m, x, top(x, z) - 0.15, z, { kind, size: s, leaves: ['#2f8f7c', '#45b39b', '#6fd0b0'], wood: '#6a3f34' })
    post(t, -4.6, 6, { high: 2 })
    post(t, 4.7, 6.4, { high: 2 })
    t.scatter(26, (pen, i) => (i % 3 ? tree(pen, 0, 0, 0, { kind: 'pine', size: 0.6 + r() * 0.5, leaves: ['#2f8f7c', '#45b39b', '#6fd0b0'], wood: '#6a3f34' }) : pen.box(0, 0, 0, 1.2, 0.8 + r(), 1, r.pick(['#d98a55', '#b45c44', '#e0a46a']), 'rock', { turn: turn(Y, r() * 3) })), { clear: (d) => d[2] > 0.5 && Math.abs(d[0]) < 0.34 })

    // ---- Who is there ----------------------------------------------------------------------------------------------------
    const deck = DECK + 0.3
    t.crew.push(
      { at: [-6.3, top(-6.3, 2.9), 2.9], sign: 0, act: 'argue', look: 1, then: { at: [-3.2, deck, 1], act: 'cheer' } },
      { at: [-2.5, deck + 2.1, -0.4], sign: 0, act: 'hammer', look: 1, then: { at: [-2.5, deck, -1.1], act: 'wave' } },
      { at: [-5.2, top(-5.2, 5), 5], sign: 0, act: 'carry', path: [[-5.2, 5], [-8.2, 2.2]], load: '#d9cfc6', then: { act: 'carry' } },
      { at: [6.3, top(6.3, 2.7), 2.7], sign: 1, act: 'argue', look: -1, then: { at: [3.1, deck, 1], act: 'cheer' } },
      { at: [2.8, deck - 1.5, 1.1], sign: 1, act: 'hammer', look: -1, then: { at: [2.4, deck, -1.1], act: 'wave' } },
      { at: [5.3, top(5.3, 4.8), 4.8], sign: 1, act: 'carry', path: [[5.3, 4.8], [8.3, 1.8]], load: '#cbbfba', then: { act: 'carry' } },
      { at: [4.3, top(4.3, 7.2), 7.2], sign: 2, act: 'stand', then: { act: 'cheer' } },
      { at: [-4.4, top(-4.4, 7.4), 7.4], sign: 2, act: 'stand', then: { act: 'wave' } },
    )
    t.spots.rules = [-7.3, top(-7.3, 4.4) + 3, 4.6]
    t.spots.news = [SX + 1, sy + 4, SZ]
    t.spots.gap = [0, DECK + 1, 0.6]
    // Even the moon is out of two halves, until both sides go by the same rules.
    for (const [g, side, tones] of [[83, -1, ['#b45c44', '#d98a55', '#f0c48a']], [84, 1, ['#2f9a8c', '#48b9a8', '#8fe0cf']]]) {
      const size = 2.3,
        soft = Fl.planet.hills(g)
      m.at({ group: g, x: 20.5 }, () =>
        m.solid([-size, -size, -size], [size, size, size], t.cell * 0.55, (x, y, z) => Math.hypot(x, y, z) <= size && z * side > 0, (x, y, z) => tones[Math.floor(soft(x * 0.9, y * 1.5, z * 0.9) * 2.99)], 'rock'))
    }
    const way = turn(Z, 0.22)
    void dial
    void text
    void TAU
    return {
      moves: (s, on) => [
        ...[[83, -1], [84, 1]].map(([g, side]) => {
          const at = spin(way, turn(Y, s * 0.14 + 0.6)),
            apart = 1 - Fl.math.smooth(0.5, 1, on)
          return [g, { turn: at, move: Fl.math.rotate(at, [0, side * 0.5 * apart, side * (0.02 + 1.3 * apart)]) }]
        }),
        [16, { turn: turn(Y, Math.sin(s * 0.33) * 0.9 - 0.4), pivot: [-7.1, 0, -4.3] }],
        [17, { turn: turn(Y, PI + Math.sin(s * 0.3 + 1) * 0.9 + 0.4), pivot: [7.1, 0, -4.5] }],
        // There and back again, as soon as there is a way.
        [18, { move: [on > 0.99 ? 6.9 * (1 - Math.cos(Math.max(0, s) * 0.42)) : 0, 0, 0] }],
      ],
    }
  },
})
