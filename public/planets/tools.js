/**
 * "The database? Which database?" Every client has servers of its own, so one of them sees the data and the others
 * hammer plugs into holes that do not fit. When MCP servers belong to the project, there is one socket for everything,
 * and everybody is connected with it. It is the planet closest to the sun: made of metal, like a big chip.
 */
Fl.plans.push({
  id: 'tools',
  face: -0.06,
  seed: 83,
  air: '#9fe8ff',
  heart: [0, 14, 1.2],
  paint(t) {
    const soft = Fl.planet.hills(83)
    return (x, y, z, up) => {
      const n = soft(x * 0.17, y * 0.17, z * 0.17) * 0.7 + soft(x * 0.44, y * 0.44, z * 0.44) * 0.3
      if (up && y > 7.4) return n > 0.54 ? '#9aa6c4' : n > 0.43 ? '#8894b4' : '#7783a4'
      // Lines like on a board for chips. They turn a corner now and then.
      const row = Math.floor(y / 0.8 + 90),
        line = Math.floor((x + z * 0.55) / 0.8 + 90),
        part = soft(Math.floor(line / 5) * 1.7, Math.floor(row / 6) * 1.9, 4)
      if (part > 0.5 ? row % 6 === 0 : line % 5 === 0) return part > 0.36 && n > 0.36 ? '#ffc56b' : '#6fd8f2'
      return n > 0.62 ? '#a5b0cc' : n > 0.5 ? '#7f8bad' : n > 0.4 ? '#66718f' : '#525c7a'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, TAU, mix, clamp, smooth, unit, sub, cross } = Fl.math,
      { C, Y, Z, dial, ring, text, cable, post } = Fl.shapes
    const WHO = ['#ff8a62', '#b9ea4e', '#b79bff'],
      DATA = '#5bb7ff',
      WEB = '#79e2c1',
      CODE = '#ff9fce',
      GOLD = '#ffc84a',
      DARK = '#262d44',
      F = 12,
      HZ = -2.9
    /** A thin stick from one place to another. */
    const stick = (o, a, b, w, hex, look, more) => {
      const d = sub(b, a),
        long = Math.hypot(...d),
        side = cross([0, 1, 0], unit(d))
      o.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - long / 2, (a[2] + b[2]) / 2, w, long, w, hex, look, { turn: Math.hypot(...side) < 1e-3 ? undefined : turn(side, Math.acos(clamp(d[1] / long, -1, 1))), ...more })
    }

    // ---- The floor is a board with lines ------------------------------------------------------------------------------------
    m.disc(0, F - 0.3, -0.6, 7.7, 0.45, '#4b5675', 'stone', { cell: 0.8 })
    const DB = [-6.4, -2.9],
      GLOBE = [6.5, -2.9],
      GRAPH = [6.9, 2.3],
      WALL = [-6.6, 3.2],
      desks = [[-2.9, 1.5, 0.26], [0, 2.7, 0], [2.9, 1.5, -0.26]]
    const line = (o, a, b, y, w, hex, more) => o.box((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]) + w, 0.08, Math.abs(a[1] - b[1]) + w, hex, 'flat', more)
    const lines = (o, y, w, hue, more) => {
      for (const [k, [[x, z], s]] of [[[-5.6, -2.9], 0.5], [[5.6, -2.9], -0.5], [[5.4, 1.9], 0.9], [[-5.2, 2.7], -0.9]].entries()) {
        line(o, [0, HZ + 2 + s], [x, HZ + 2 + s], y, w, hue(k), more)
        line(o, [x, HZ + 2 + s], [x, z], y, w, hue(k), more)
      }
      for (const [k, [x, z]] of desks.entries()) line(o, [x * 0.5, HZ + 2], [x * 0.5, z - 0.5], y, w, hue(k + 4), more)
    }
    lines(m, F + 0.14, 0.44, () => '#333c58')
    t.grows(() => lines(m, F + 0.2, 0.18, (k) => [DATA, WEB, CODE, GOLD, ...WHO][k], { glow: 0.55 }), 5)

    // ---- One socket for everything --------------------------------------------------------------------------------------------
    t.grows(() => {
      m.disc(0, F + 0.1, HZ, 2.9, 0.7, '#dfe6f7', 'plain', { cell: 0.44 })
      m.disc(0, F + 0.8, HZ, 2.4, 0.5, '#aeb9d8', 'plain', { cell: 0.44 })
      for (let i = 0; i < 9; i++) m.disc(0, F + 1.3 + i * 0.7, HZ, i % 3 === 2 ? 1.5 : 1.7, 0.71, i % 3 === 2 ? '#9fe8ff' : '#eef2fb', i % 3 === 2 ? 'flat' : 'plain', { cell: 0.4, glow: i % 3 === 2 ? 0.45 : 0 })
      for (let k = 0; k < 8; k++)
        for (const y of [1.7, 3.8, 5.9]) {
          const a = (k / 8) * TAU,
            put = (out, side, dy, w, h, hex, more) => m.box(Math.sin(a) * out + Math.cos(a) * side, F + y + dy, HZ + Math.cos(a) * out - Math.sin(a) * side, w, h, 0.16, hex, 'flat', { turn: turn(Y, a), ...more })
          put(1.74, 0, 0, 0.84, 0.84, DARK)
          for (const s of [-1, 1]) put(1.8, s * 0.17, 0.26, 0.13, 0.36, GOLD, { glow: 0.5 })
        }
      m.disc(0, F + 7.6, HZ, 2.3, 0.46, '#dfe6f7', 'plain', { cell: 0.44 })
      m.disc(0, F + 8.06, HZ, 1.8, 0.9, '#9fe8ff', 'flat', { cell: 0.4, glow: 0.4 })
      m.disc(0, F + 8.96, HZ, 2.1, 0.4, '#eef2fb', 'plain', { cell: 0.44 })
      // On top there is a plug, and it turns.
      m.at({ y: F + 9.9, z: HZ, group: 57 }, () => {
        m.box(0, 0, 0, 0.44, 1, 0.44, '#4b5675')
        m.box(0, 0.9, 0, 1.3, 0.6, 1, GOLD, 'plain', { glow: 0.1 })
        m.box(0, 1.5, 0, 2.1, 1.5, 1.2, GOLD, 'plain', { glow: 0.1 })
        m.box(0, 3, 0, 2.3, 0.36, 1.4, '#ffe08a', 'plain', { glow: 0.1 })
        for (const s of [-1, 1]) m.box(s * 0.56, 3.36, 0, 0.36, 1.3, 0.24, '#eef2fb', 'plain', { shine: 1 })
      })
      m.at({ y: F + 6.4, z: HZ, group: 58 }, () => ring(m, 0, 0, 0, 3.2, 12, [0.3, 0.3, 1.1], (i) => [DATA, WEB, CODE, GOLD][i % 4], { flat: true, look: 'flat', glow: 0.6 }))
    }, 8)
    lamp(0, F + 4, HZ + 3.4, '#a6e8ff', 9, 0.7)

    // ---- What one can connect with ------------------------------------------------------------------------------------------------
    // A database.
    const dy = top(...DB) - 0.2
    m.disc(DB[0], dy - 0.3, DB[1], 2.6, 0.6, '#4b5675', 'stone', { cell: 0.5 })
    for (let i = 0; i < 3; i++) {
      m.disc(DB[0], dy + 0.3 + i * 1.8, DB[1], 2.2, 1.46, i & 1 ? '#4a93ec' : '#3d84e0', 'plain', { cell: 0.44 })
      m.disc(DB[0], dy + 1.76 + i * 1.8, DB[1], 2, 0.34, '#cfe6ff', 'flat', { cell: 0.44, glow: 0.24 })
      for (const s of [-0.9, -0.3]) m.box(DB[0] + s + 0.9, dy + 0.84 + i * 1.8, DB[1] + 2.16, 0.34, 0.34, 0.14, s < -0.5 ? C.lime : '#eaf5ff', 'flat', { glow: 0.7 })
    }
    m.disc(DB[0], dy + 5.64, DB[1], 2.2, 0.3, '#7fb9fb', 'plain', { cell: 0.44 })
    lamp(DB[0] + 1.6, dy + 3, DB[1] + 3, '#8fcaff', 6, 0.6)
    // The web.
    const gy = top(...GLOBE) - 0.2,
      soft = Fl.planet.hills(6)
    m.disc(GLOBE[0], gy - 0.2, GLOBE[1], 1.7, 0.7, '#4b5675', 'stone', { cell: 0.5 })
    m.box(GLOBE[0], gy + 0.5, GLOBE[1], 0.5, 1.2, 0.5, '#aeb9d8')
    m.at({ x: GLOBE[0], y: gy + 3.9, z: GLOBE[1], group: 59 }, () => m.ball(0, 0, 0, 2.2, WEB, 'plain', { cell: 0.42, shine: 0.6, glow: 0.06, paint: (x, y, z) => (soft(x * 0.7 + 3, y * 0.7, z * 0.7) > 0.54 ? '#8be08a' : '#4fb9e6') }))
    for (const a of [0, 1.57]) m.at({ x: GLOBE[0], y: gy + 3.9, z: GLOBE[1], angle: a + 0.5 }, () => ring(m, 0, 0, 0, 2.66, 26, [0.2, 0.66, 0.2], '#eef2fb', { glow: 0.14 }))
    lamp(GLOBE[0] - 1.6, gy + 3.4, GLOBE[1] + 3, '#a0f2dc', 6, 0.5)
    // The code: what calls what.
    const cy = top(...GRAPH)
    m.disc(GRAPH[0], cy - 0.4, GRAPH[1], 1.5, 0.8, '#4b5675', 'stone', { cell: 0.5 })
    m.disc(GRAPH[0], cy + 0.4, GRAPH[1], 1, 0.3, CODE, 'flat', { cell: 0.4, glow: 0.4 })
    m.at({ x: GRAPH[0], y: cy, z: GRAPH[1], group: 60 }, () => {
      const nodes = [[0, 2, 0], [-1.3, 2.9, 0.3], [1.2, 3, -0.4], [-0.8, 4.2, -0.3], [0.9, 4.5, 0.5], [0, 3.4, 0.9]]
      for (const [a, b] of [[0, 1], [0, 2], [1, 3], [2, 4], [0, 5], [5, 4], [1, 5]]) stick(m, nodes[a], nodes[b], 0.12, '#ffd9ec', 'flat', { glow: 0.35 })
      nodes.forEach(([x, y, z], i) => m.box(x, y - 0.32, z, 0.64, 0.64, 0.64, i & 1 ? CODE : i & 2 ? '#ffd45c' : '#c6a7ff', 'plain', { glow: 0.3 }))
    })
    lamp(GRAPH[0] - 1, cy + 3, GRAPH[1] + 1.6, '#ffc0e0', 4.5, 0.5)

    // ---- Where they sit ---------------------------------------------------------------------------------------------------------------
    desks.forEach(([x, z, angle], k) => m.at({ x, y: F + 0.1, z, angle }, () => {
      m.box(0, 0, 0, 2.3, 1, 1, '#5d688a')
      m.box(0, 1, 0, 2.6, 0.22, 1.3, '#dfe6f7')
      m.box(0, 1.22, -0.1, 0.3, 0.4, 0.3, DARK)
      m.box(0, 1.56, -0.1, 2.1, 1.5, 0.26, DARK)
      m.box(0, 3.06, -0.1, 2.3, 0.2, 0.4, WHO[k], 'flat', { glow: 0.3 })
      m.box(0, 0.3, 0.52, 1.8, 0.34, 0.1, WHO[k], 'flat', { glow: 0.2 })
    }))
    const screen = (k, draw) => m.at({ x: desks[k][0], y: F + 1.66, z: desks[k][1], angle: desks[k][2] }, draw)
    /** The screen of a desk: which of the four it can see. */
    const sees = (o, list) => list.forEach((hex, i) => {
      const x = (i & 1 ? 0.5 : -0.5) * (list.length > 1 ? 1 : 0),
        y = list.length > 1 ? (i < 2 ? 0.72 : 0.12) : 0.34
      o.box(x, y, 0.07, 0.74, 0.48, 0.08, hex, 'flat', { glow: 0.6 })
    })
    t.grows(() => desks.forEach((_, k) => screen(k, () => sees(m, [DATA, WEB, CODE, GOLD]))), 5)
    t.was((o) => desks.forEach(([x, z, angle], k) => o.at({ x, y: F + 1.66, z, angle }, () => (k ? text(o, '?', 0, 0.16, 0.06, 0.2, '#ffb65c', { glow: 0.6, look: 'flat', deep: 0.08 }) : sees(o, [DATA])))))
    for (const [x, z] of desks) lamp(x, F + 2.6, z + 1.6, '#bfe6ff', 3.6, 0.5)

    // ---- Cables --------------------------------------------------------------------------------------------------------------------------
    const plug = (o, x, y, z, hex, a = 0) => o.at({ x, y, z, angle: a }, () => {
      o.box(0, 0, 0, 0.9, 0.6, 0.7, hex)
      for (const s of [-1, 1]) o.box(0.72, 0.2, s * 0.17, 0.6, 0.16, 0.14, '#eef2fb')
    })
    t.grows(() => {
      const big = { size: 0.26, step: 0.55, glow: 0.34 }
      cable(m, [DB[0] + 1.6, dy + 4.6, DB[1] + 0.4], [-1.6, F + 6.2, HZ], DATA, { sag: 1.2, ...big })
      cable(m, [GLOBE[0] - 1.9, gy + 3.9, GLOBE[1] + 0.2], [1.6, F + 6.2, HZ], WEB, { sag: 1.4, ...big })
      cable(m, [GRAPH[0] - 0.6, cy + 0.8, GRAPH[1] - 0.8], [1.6, F + 4.1, HZ + 0.7], CODE, { sag: 0.5, ...big })
      cable(m, [WALL[0] + 0.8, top(...WALL) + 3.4, WALL[1] - 0.6], [-1.6, F + 4.1, HZ + 0.7], GOLD, { sag: 0.8, ...big })
    }, 7)
    t.was((o) => {
      // One of them has got it, and it took the whole day.
      cable(o, [-2.9, F + 1.8, 1], [DB[0] + 1.6, dy + 2.6, DB[1] + 1.4], '#79e2c1', { sag: 0.9, size: 0.24, glow: 0.3 })
      // The others have cables, too. They only end somewhere.
      const mess = [
        [[0.4, F + 0.9, 3], [2, top(2, 7.6) + 0.3, 7.6], '#b79bff', -0.5], [[3.3, F + 0.9, 2], [5.4, top(5.4, 4.3) + 0.4, 4.3], '#b9ea4e', 0.3], [[-1.4, F + 0.3, -1.4], [3.4, F + 0.3, -0.4], '#ff8a62', -1.7], [[-4.4, F + 0.3, 0.2], [1.6, F + 0.3, -1.7], '#ffc84a', -2.3],
        [[2.2, F + 0.3, -3.9], [-2.6, F + 0.3, -2.4], '#5bb7ff', -1.9], [[4.6, F + 0.3, -1.2], [-0.4, F + 0.3, 0.4], '#ff9fce', -1.2], [[-3, top(-3, 6.8) + 0.2, 6.8], [0.2, F + 0.3, 4.4], '#79e2c1', -0.7],
      ]
      for (const [a, b, hex, sag] of mess) cable(o, a, b, hex, { sag, size: 0.22, step: 0.42 })
      plug(o, 2.2, top(2.2, 7.8) + 0.1, 7.7, '#b79bff', -0.6)
      plug(o, 3.6, F + 0.2, -0.4, '#ff8a62', 0.3)
      plug(o, 1.9, F + 0.2, -1.8, '#ffc84a', 0.2)
      plug(o, -2.9, F + 0.2, -2.3, '#5bb7ff', 3)
      plug(o, -3.3, top(-3.3, 7) + 0.1, 7, '#79e2c1', 2.6)
    })

    // ---- A plug with corners, and a round hole ------------------------------------------------------------------------------------------------
    const PX = 6,
      PZ = 5.1,
      py = top(PX, PZ)
    m.box(PX, py - 0.5, PZ, 2, 0.9, 1.4, '#4b5675', 'stone')
    t.was((o) => o.at({ x: PX, y: py + 0.3, z: PZ, angle: -0.5 }, () => {
      for (const s of [-1, 1]) o.box(s * 1.5, 0, 0, 0.26, 3.6, 0.26, '#aeb9d8')
      o.box(0, 1.1, 0, 3.5, 2.3, 0.5, '#dfe6f7')
      dial(o, -0.86, 2.2, 0.28, 0.6, 0.12, DARK, 'flat', { cell: 0.24 })
      o.box(0.78, 1.66, 0.28, 1, 1, 0.12, DARK, 'flat')
      o.box(0, 3.4, 0, 3.8, 0.24, 0.8, '#ff8f6b')
      // Somebody has tried it with force.
      o.box(-0.86, 1.72, 0.9, 1, 1, 1, '#b9ea4e')
      for (const s of [-1, 1]) o.box(-0.86 + s * 0.24, 2.1, 0.42, 0.18, 0.18, 0.5, '#eef2fb')
      for (let i = 0; i < 4; i++) o.box(-1.5 + i * 0.5, 2.9 + (i & 1) * 0.3, 0.5, 0.16, 0.5, 0.1, '#ffe27a', 'flat', { glow: 0.9, turn: turn(Z, (i - 1.5) * -0.5) })
    }))
    t.grows(() => m.at({ x: PX, y: py + 0.4, z: PZ, angle: -0.5 }, () => {
      // It is not needed any more. Somebody put a plant there.
      m.box(0, 0, 0, 1, 0.9, 1, '#ff8f6b')
      m.box(0, 0.9, 0, 0.2, 0.9, 0.2, '#4f9f4c')
      for (const [x, y, z] of [[0, 1.5, 0], [0.5, 1.2, 0.2], [-0.5, 1.3, -0.1], [0.1, 1.9, 0.1]]) m.box(x, y, z, 0.8, 0.6, 0.8, '#7ecb5c', 'leaves', { wind: 0.1 })
    }), 4)

    // ---- Tools that are there already ----------------------------------------------------------------------------------------------------------
    const wy = top(...WALL)
    const wall = (draw) => m.at({ x: WALL[0], y: wy, z: WALL[1], angle: 0.5 }, draw)
    wall(() => {
      m.box(0, -0.5, 0, 5, 0.8, 1.2, '#4b5675', 'stone')
      for (const s of [-1, 1]) m.box(s * 2.4, 0.3, 0, 0.36, 4.5, 0.5, '#8c5a3a', 'planks')
      m.box(0, 0.9, -0.06, 4.6, 3.7, 0.26, '#c99a66', 'planks')
      m.box(0, 4.6, 0, 5.4, 0.34, 0.9, '#8c5a3a', 'planks')
      m.box(0, 0.7, 0.2, 4.6, 0.24, 0.7, '#8c5a3a', 'planks')
    })
    const grey = '#dfe6f7'
    const kinds = [
      (o) => (o.box(0, 0, 0, 0.2, 0.9, 0.14, '#ff8f6b'), o.box(0, 0.86, 0, 0.66, 0.34, 0.2, grey)),
      (o) => (o.box(0, 0, 0, 0.22, 0.8, 0.14, grey), o.box(-0.18, 0.76, 0, 0.18, 0.4, 0.16, grey), o.box(0.18, 0.76, 0, 0.18, 0.4, 0.16, grey)),
      (o) => (o.box(0, 0, 0, 0.16, 0.6, 0.14, '#4b5675'), dial(o, 0, 0.88, 0, 0.38, 0.14, GOLD, 'flat', { cell: 0.2 }), dial(o, 0, 0.88, 0.08, 0.22, 0.1, '#bff0ff', 'flat', { cell: 0.15, glow: 0.3 })),
      (o) => (o.box(0, 0, 0, 0.3, 0.5, 0.22, '#e2503f'), o.box(0, 0.5, 0, 0.12, 0.7, 0.1, grey)),
      (o) => (o.box(0, 0, 0, 0.2, 0.7, 0.14, '#5bb7ff'), o.box(0, 0.7, 0, 0.44, 0.5, 0.18, '#fff1cf')),
      (o) => (o.box(0, 0, 0, 0.16, 0.9, 0.14, GOLD), o.box(0.14, 0.06, 0, 0.24, 0.14, 0.14, GOLD), o.box(0, 0.86, 0, 0.5, 0.4, 0.14, GOLD)),
      (o) => (o.box(0, 0, 0, 0.36, 1.2, 0.12, '#ffe08a'), [0.2, 0.5, 0.8].forEach((y) => o.box(0.08, y, 0.07, 0.16, 0.08, 0.06, DARK))),
      (o) => (o.box(0, 0.24, 0, 0.24, 0.9, 0.16, '#a57bff'), o.box(0, 0, 0, 0.14, 0.26, 0.12, '#fff1cf')),
      (o) => (o.box(0, 0, 0, 0.44, 0.36, 0.2, '#8c5534'), o.box(0, 0.36, 0, 0.34, 0.86, 0.08, grey)),
      (o) => (o.box(0, 0, 0, 0.5, 0.56, 0.24, '#79e2c1'), o.box(-0.13, 0.56, 0, 0.1, 0.4, 0.1, grey), o.box(0.13, 0.56, 0, 0.1, 0.4, 0.1, grey)),
    ]
    t.comes(() => wall(() => kinds.forEach((draw, k) => m.at({ x: -1.8 + (k % 5) * 0.9, y: 2.9 - Math.floor(k / 5) * 1.6, z: 0.2 }, () => draw(m)))), null, { needs: 4 })
    t.grows(() => wall(() => {
      // That many are there from the beginning.
      m.box(0, 5, 0, 2.9, 2.1, 0.4, DARK)
      text(m, '91', 0, 5.22, 0.28, 0.32, GOLD, { glow: 0.8, look: 'flat', deep: 0.14 })
    }), 5)
    t.was((o) => o.at({ x: WALL[0], y: wy, z: WALL[1], angle: 0.5 }, () => {
      for (let k = 0; k < 10; k++) o.box(-1.8 + (k % 5) * 0.9, 3.9 - Math.floor(k / 5) * 1.6, 0.2, 0.12, 0.12, 0.3, DARK)
      text(o, '?', 0, 5, 0, 0.3, '#ffb65c', { glow: 0.6, look: 'flat' })
      // The last one that was there.
      o.box(1.9, 0.94, 0.4, 0.2, 0.2, 1.1, '#ff8f6b', 'plain', { turn: turn(Y, 0.7) })
    }))
    lamp(WALL[0] + 1.6, wy + 3, WALL[1] + 2, '#ffe0a8', 5, 0.6)

    // ---- Sixty tools on one back ------------------------------------------------------------------------------------------------------------------------
    const BX = 2.7,
      BZ = 5,
      by = top(BX, BZ + 0.6)
    t.was((o) => o.at({ x: BX, y: by, z: BZ, group: 61 }, () => {
      o.box(0, 0.5, 0, 1.9, 2, 0.9, '#8c5a3a', 'planks')
      o.box(0, 1.9, 0, 2.1, 0.5, 1.1, '#a8703f', 'planks')
      for (const s of [-1, 1]) o.box(s * 1.1, 0.7, 0, 0.5, 1.1, 0.7, s < 0 ? '#5bb7ff' : '#ff8fbd')
      // Everything that does not fit in goes on top.
      for (const s of [-1, 1]) o.box(s * 0.36 - 0.9, 2.2, -0.2, 0.14, 4.6, 0.14, '#e6bd82', 'plain', { turn: turn(Z, 0.14) })
      for (let i = 0; i < 6; i++) o.box(-1 - i * 0.1, 2.7 + i * 0.68, -0.2, 0.8, 0.13, 0.14, '#e6bd82', 'plain', { turn: turn(Z, 0.14) })
      o.box(0.5, 2.3, 0, 0.24, 3.2, 0.24, '#8c5534', 'plain', { turn: turn(Z, -0.1) })
      o.box(0.74, 5.2, 0, 1.5, 0.8, 0.8, '#aeb9d8', 'plain', { turn: turn(Z, -0.1), shine: 1 })
      o.box(1.2, 2.3, 0.1, 0.2, 2.2, 0.2, '#5bb7ff', 'plain', { turn: turn(Z, -0.42) })
      o.box(1.76, 3.8, 0.1, 0.9, 0.9, 0.3, '#fff1cf', 'plain', { turn: turn(Z, -0.42) })
      o.box(0, 2.3, 0.2, 0.9, 1, 0.8, '#79e2c1')
      o.box(-0.2, 3.3, 0.2, 1.1, 0.24, 1, '#2f9f97')
      dial(o, 0.1, 4.2, 0.4, 0.66, 0.2, DARK, 'plain', { cell: 0.24 })
      o.box(0.1, 2.9, 0.4, 0.2, 0.8, 0.16, DARK)
      o.box(-0.4, 3.5, 0.3, 0.34, 1.7, 0.2, '#ff8f6b', 'plain', { turn: turn(Z, 0.3) })
      for (let i = 0; i < 3; i++) o.box(0.9 - i * 0.66, 2.34, 0.62, 0.44, 0.5, 0.3, [GOLD, '#a57bff', '#e2503f'][i])
      // A whole umbrella, because one never knows.
      o.box(-0.1, 4.6, -0.1, 0.14, 2.6, 0.14, DARK)
      for (let i = 0; i < 4; i++) o.box(-0.1, 6.4 + i * 0.3, -0.1, 2.9 - i * 0.7, 0.32, 2.9 - i * 0.7, i & 1 ? '#fff1cf' : '#ff7a8f')
    }))
    // Afterwards somebody brings the one that is needed.
    t.grows(() => m.at({ group: 62 }, () => {
      m.box(0, 0, 0, 1, 0.36, 0.8, '#eef2fb')
      m.box(0, 0.06, 0.42, 0.44, 0.22, 0.08, '#9fe8ff', 'flat', { glow: 0.9 })
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        m.box(a * 0.66, 0.24, b * 0.56, 0.34, 0.1, 0.14, '#4b5675')
        m.box(a * 0.86, 0.34, b * 0.6, 0.8, 0.06, 0.16, '#9fe8ff', 'flat', { glow: 0.3, turn: turn(Y, a * b) })
      }
      m.box(0, -0.5, 0, 0.08, 0.5, 0.08, DARK)
      m.at({ y: -1.5 }, () => kinds[1](m))
    }), 3)

    // ---- All around -------------------------------------------------------------------------------------------------------------------------------------------
    post(t, -4.7, 5.9, { color: '#bfe6ff' })
    post(t, 0.2, 6.9, { color: '#bfe6ff' })
    t.scatter(40, (pen, i) => {
      if (i % 3 === 0) {
        // A chip with its legs.
        const w = 1.6 + r() * 1.2
        pen.box(0, 0, 0, w, 0.66, w, DARK)
        pen.box(0, 0.66, 0, w * 0.5, 0.12, w * 0.5, '#4b5675')
        for (const s of [-1, 1]) for (let k = 0; k < 3; k++) pen.box(s * (w / 2 + 0.14), 0.1, (k - 1) * w * 0.3, 0.34, 0.2, 0.2, '#dfe6f7')
        return
      }
      if (i % 3 === 1) {
        // A lamp for everything that works.
        pen.box(0, 0, 0, 0.5, 0.4, 0.5, '#4b5675')
        pen.box(0, 0.4, 0, 0.42, 0.6, 0.42, [GOLD, '#9fe8ff', C.lime, CODE][i % 4], 'flat', { glow: 0.85 })
        return
      }
      const h = 0.9 + r() * 1.1
      pen.box(0, 0, 0, 0.9, h, 0.9, r.pick(['#3d84e0', '#dfe6f7', '#ffb45c', '#5d688a']))
      pen.box(0, h, 0, 0.96, 0.16, 0.96, '#dfe6f7')
    })

    t.crew.push(
      { at: [-4.7, F + 0.15, 2], sign: 0, act: 'stand', look: 1, then: { act: 'wave' } },
      { at: [4.6, top(4.6, 6.3), 6.3], sign: 1, act: 'hammer', look: 1, then: { at: [4.7, F + 0.15, 1.9], act: 'read', look: -1 } },
      { at: [1.7, F + 0.15, 3.7], sign: 2, act: 'ask', look: -1, then: { at: [1.7, F + 0.15, 3.3], act: 'cheer' } },
      { at: [-4.3, top(-4.3, 4.9), 4.9], sign: 2, act: 'ask', look: -1, then: { act: 'wave' } },
      { at: [-6.9, top(-6.9, 5.9), 5.9], sign: 1, act: 'stand', look: 1, then: { act: 'carry', path: [[-6.6, 5.6], [-3.4, 6.5]], load: '#ffc84a' } },
      { at: [2.7, top(2.7, 6.1), 6.1], sign: 0, act: 'stand', look: 1, then: { act: 'walk', path: [[2.7, 6.1], [0.9, 7.6]] } },
      { at: [-0.9, top(-0.9, 7), 7], sign: 1, act: 'stand', look: 1, then: { act: 'cheer' } },
      { at: [7.3, top(7.3, 4.6), 4.6], sign: 2, act: 'stand', look: -1, then: { act: 'wave' } },
    )
    t.spots.data = [DB[0] + 0.6, dy + 4, DB[1] + 1]
    t.spots.built = [WALL[0] + 0.4, wy + 3.6, WALL[1]]
    t.spots.pack = [BX, by + 3.6, BZ + 0.6]
    const HAND = [WALL[0] + 1.4, wy + 5.4, WALL[1] + 1.6]
    return {
      tower: [0, F + 8.6, HZ],
      beams: [...desks.map(([x, z]) => ({ at: [x, F + 3.5, z] })), { at: [DB[0], dy + 6.2, DB[1]] }, { at: [GLOBE[0], gy + 6.8, GLOBE[1]] }, { at: [GRAPH[0], cy + 5.4, GRAPH[1]] }],
      moves: (s, on) => {
        const u = (s * 0.13) % 1,
          go = smooth(0.08, 0.42, u) - smooth(0.56, 0.9, u)
        return [
          [57, { turn: turn(Y, s * 0.6), pivot: [0, F + 9.9, HZ] }],
          [58, { turn: turn(Y, -s * 0.5), pivot: [0, F + 6.4, HZ] }],
          [59, { turn: turn(Y, s * 0.3), pivot: [GLOBE[0], gy + 3.9, GLOBE[1]] }],
          [60, { turn: turn(Y, s * 0.36), pivot: [GRAPH[0], cy, GRAPH[1]] }],
          [61, { turn: turn(Z, Math.sin(s * 1.3) * 0.05), pivot: [BX, by, BZ] }],
          [62, { move: [mix(HAND[0], BX - 1, go), HAND[1] + Math.sin(go * Math.PI) * 1.6 + Math.sin(s * 3) * 0.12 - go * 0.6, mix(HAND[2], BZ + 1.2, go)], turn: turn(Z, Math.cos(u * Math.PI * 2) * 0.06), size: on > 0.985 ? 1 : 0 }],
        ]
      },
    }
  },
})
