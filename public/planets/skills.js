/**
 * "Only one of them can do it." One client has the release skill, another one sees the database, and the third has
 * neither. When skills and MCP servers belong to the project, there is one place for both: a shelf on one side, the
 * servers on the other, and one socket in the middle to which everybody is connected. It is made like a big chip.
 */
Fl.plans.push({
  id: 'skills',
  face: 0.02,
  seed: 83,
  air: '#9fe8ff',
  heart: [0, 14, 1.2],
  // Where Fledgent comes down, and with what.
  help: { x: 5.3, z: 7.4, tool: 'plug' },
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
      { turn, spin, TAU, mix, clamp, smooth, unit, sub, cross } = Fl.math,
      { C, X, Y, Z, dial, ring, text, cable, post, awning } = Fl.shapes
    const WHO = ['#ff8a62', '#b9ea4e', '#b79bff'],
      KINDS = ['#ffc84a', '#5bb7ff', '#c9f55c', '#ff7a8f', '#79e2c1', '#a57bff'],
      DATA = '#5bb7ff',
      WEB = '#79e2c1',
      CODE = '#ff9fce',
      GOLD = '#ffc84a',
      DARK = '#262d44',
      F = 12,
      HZ = -2.9
    /** What somebody can do is in a cube: one color for each skill, and a small mark on its front. It has five boxes. */
    const cube = (o, x, y, z, s, k, more = {}) => {
      o.box(x, y, z, s, s, s, KINDS[k % 6], 'plain', { shine: 1, glow: 0.14, ...more })
      o.box(x, y + s * 0.2, z + s * 0.5, s * 0.66, s * 0.6, s * 0.08, '#ffffff', 'flat', { glow: 0.25, ...more })
      for (const [a, b] of [[[0.1, 0.5], [0, 0.38], [-0.1, 0.26]], [[-0.14, 0.5], [0.14, 0.5], [0, 0.3]], [[-0.14, 0.34], [0, 0.34], [0.14, 0.5]], [[0, 0.52], [0, 0.4], [0, 0.28]], [[-0.14, 0.3], [0, 0.42], [0.14, 0.54]], [[-0.12, 0.5], [0.12, 0.5], [0.12, 0.3]]][k % 6]) o.box(x + a * s, y + b * s, z + s * 0.56, s * 0.17, s * 0.15, s * 0.08, DARK, 'flat', more)
    }
    /** A thin stick from one place to another. */
    const stick = (o, a, b, w, hex, look, more) => {
      const d = sub(b, a),
        long = Math.hypot(...d),
        side = cross([0, 1, 0], unit(d))
      o.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - long / 2, (a[2] + b[2]) / 2, w, long, w, hex, look, { turn: Math.hypot(...side) < 1e-3 ? undefined : turn(side, Math.acos(clamp(d[1] / long, -1, 1))), ...more })
    }
    /** A dark sign with a word on it, high above what it is about. */
    const sign = (word, hex, x, y, z, size) => {
      const w = Fl.letters.dots(word).width * size + 1
      m.box(x, y, z, w, size * 7 + 0.9, 0.5, DARK)
      m.box(x, y - 0.14, z, w + 0.3, 0.16, 0.7, hex, 'flat', { glow: 0.3 })
      Fl.letters.write(m, word, { x, y: y + 0.45, z: z + 0.3, size, deep: 0.14, color: hex, glow: 0.45 })
    }

    // ---- The floor is a board with lines ------------------------------------------------------------------------------------
    m.disc(0, F - 0.3, -0.6, 7.7, 0.45, '#4b5675', 'stone', { cell: 0.8 })
    const SHELF = [-5.5, -3.3, 0.4],
      DB = [5.5, -4.2],
      GLOBE = [8.3, 0.1],
      GRAPH = [7.1, 4.2],
      desks = [[-3.3, 1.5, 0.3], [0, 2.9, 0], [3.3, 1.5, -0.3]]
    const line = (o, a, b, y, w, hex, more) => o.box((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.abs(a[0] - b[0]) + w, 0.08, Math.abs(a[1] - b[1]) + w, hex, 'flat', more)
    const lines = (o, y, w, hue, more) => {
      for (const [k, way] of [[[0, -1.5], [-4.8, -1.5]], [[0, -1.9], [4.5, -1.9], [4.5, -3]], [[0, -1.1], [6.5, -1.1]], [[0, -0.3], [5.7, -0.3], [5.7, 3]], [[0, -0.7], [-5.9, -0.7], [-5.9, 3]]].entries())
        for (let i = 1; i < way.length; i++) line(o, way[i - 1], way[i], y, w, hue(k), more)
      for (const [k, [x, z]] of desks.entries()) line(o, [x * 0.5, HZ + 2], [x * 0.5, z - 0.5], y, w, hue(k + 5), more)
    }
    lines(m, F + 0.14, 0.44, () => '#333c58')
    t.grows(() => lines(m, F + 0.2, 0.18, (k) => [GOLD, DATA, WEB, CODE, C.lime, ...WHO][k], { glow: 0.55 }), 5)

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
    // That many tools are in it from the beginning.
    t.grows(() => {
      m.box(0, F + 4.4, HZ + 1.8, 2.9, 2.1, 0.4, DARK)
      text(m, '91', 0, F + 4.62, HZ + 2.08, 0.32, GOLD, { glow: 0.8, look: 'flat', deep: 0.14 })
    }, 5)

    // ---- The shelf with the skills ---------------------------------------------------------------------------------------------
    const sy = F - 0.1,
      shelf = (draw, o = m) => o.at({ x: SHELF[0], y: sy, z: SHELF[1], angle: SHELF[2] }, draw)
    shelf(() => m.box(0, -2.2, 0, 7, 2.5, 3.2, '#4b5675', 'stone'))
    t.grows(() => shelf(() => {
      m.box(0, 0.3, -1, 6.5, 7.6, 0.9, '#d95f78')
      m.box(0, 0.5, -0.5, 5.7, 7.2, 0.16, '#5b2c4c')
      for (const s of [-1, 1]) {
        m.box(s * 3.1, 0.3, 0, 0.5, 7.7, 2.6, '#ef8293')
        m.box(s * 3.1, 0.3, 1.36, 0.7, 7.9, 0.26, '#fff1e6')
      }
      for (const y of [0.3, 2.7, 5.1]) m.box(0, y, 0.2, 5.8, 0.26, 2.1, '#fff1e6')
      m.box(0, 7.9, 0, 7.1, 0.5, 3, '#ef8293')
      m.at({ z: 1.5 }, () => awning(m, 8.1, 0.2, 7, '#ff7a8f', 1.3))
      sign('SKILLS', GOLD, 0, 8.6, 0.7, 0.17)
    }), 8)
    // Nine cubes fly in from everywhere, and all parts of one stay together on their way.
    let home
    t.comes(
      () => shelf(() => {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) cube(m, -1.9 + i * 1.9, 0.57 + j * 2.4, 0.3, 1.34, i * 2 + j)
      }),
      (b, n) => {
        if (n % 5 === 0) home = [b.x, b.y, b.z]
        const k = Math.floor(n / 5),
          a = 0.5 + k * 2.4,
          far = 13.4 + ((k * 7) % 5) * 1.1
        return [Math.sin(a) * far + b.x - home[0], 4 + ((k * 5) % 9) * 1.5 + b.y - home[1], Math.cos(a) * far * 0.8 + b.z - home[2]]
      },
      { needs: 9 },
    )
    lamp(SHELF[0] + 1.6, sy + 4.6, SHELF[1] + 3.6, '#ffd0c0', 8, 0.7)
    // Before, there is only a sign that points everywhere.
    t.was((o) => shelf(() => {
      o.box(0, 0.2, 0, 0.5, 7.4, 0.5, '#8c5534', 'planks')
      for (const [y, a, w, hex] of [[6, 0.5, 3.6, GOLD], [4.5, -0.7, 3.2, '#ff8f9f'], [3, 0.2, 3.9, '#8fd8ff']])
        o.at({ x: 0, y, z: 0.3, angle: a }, () => {
          o.box(Math.sign(a) * 1.2, 0, 0, w, 1, 0.24, hex, 'planks')
          o.box(Math.sign(a) * (1.2 + w / 2 + 0.2), 0.25, 0, 0.5, 0.5, 0.24, hex, 'planks')
          for (const k of [-0.8, 0, 0.8]) o.box(Math.sign(a) * 1.2 + k, 0.4, 0.16, 0.5, 0.18, 0.08, '#ffffff', 'flat')
        })
      text(o, '?', 0, 7.5, 0, 0.42, '#ffe27a', { glow: 0.6, look: 'flat' })
    }, o))

    // ---- The servers: what one can connect with ---------------------------------------------------------------------------------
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
    t.grows(() => {
      for (const s of [-1, 1]) m.box(DB[0] + s * 1.3, dy + 5.8, DB[1], 0.2, 1.6, 0.2, '#aeb9d8')
      sign('MCP', '#8fd0ff', DB[0], dy + 7.2, DB[1] + 0.2, 0.2)
    }, 5)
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

    // ---- Where they sit ---------------------------------------------------------------------------------------------------------
    const desk = (k, draw, o = m) => o.at({ x: desks[k][0], y: F + 0.1, z: desks[k][1], angle: desks[k][2] }, draw)
    desks.forEach((_, k) => desk(k, () => {
      m.box(0, 0, 0, 3.3, 1, 1, '#5d688a')
      m.box(0, 1, 0, 3.6, 0.22, 1.4, '#dfe6f7')
      m.box(-0.5, 1.22, -0.1, 0.3, 0.4, 0.3, DARK)
      m.box(-0.5, 1.56, -0.1, 2.1, 1.5, 0.26, DARK)
      m.box(-0.5, 3.06, -0.1, 2.3, 0.2, 0.4, WHO[k], 'flat', { glow: 0.3 })
      m.box(0, 0.3, 0.52, 2.8, 0.34, 0.1, WHO[k], 'flat', { glow: 0.2 })
      // A place for what one can do.
      m.box(1.2, 1.22, 0, 1.06, 0.1, 1.06, DARK)
    }))
    /** What is on the screen of a desk: what it is connected with. */
    const sees = (o, list) => list.forEach((hex, i) => o.box(-0.5 + (list.length > 1 ? (i & 1 ? 0.5 : -0.5) : 0), 1.56 + (list.length > 1 ? (i < 2 ? 0.8 : 0.2) : 0.5), 0.07, 0.74, 0.48, 0.08, hex, 'flat', { glow: 0.6 }))
    const skill = (o) => cube(o, 1.2, 1.34, 0, 0.94, 0, { glow: 0.3 })
    // One has the skill, one has the database, and one has neither. Afterwards all of them have both.
    desk(0, () => skill(m))
    t.grows(() => desks.forEach((_, k) => desk(k, () => (sees(m, [DATA, WEB, CODE, GOLD]), k && skill(m)))), 5)
    t.was((o) => desks.forEach((_, k) => desk(k, () => {
      if (k === 1) sees(o, [DATA])
      else text(o, '?', -0.5, 1.76, 0.06, 0.2, '#ffb65c', { glow: 0.6, look: 'flat', deep: 0.08 })
      if (k) text(o, '?', 1.2, 1.44, 0, 0.16, '#ffb65c', { glow: 0.6, look: 'flat', deep: 0.1 })
    }, o)))
    for (const [x, z] of desks) lamp(x, F + 2.6, z + 1.6, '#bfe6ff', 3.6, 0.5)

    // ---- Cables --------------------------------------------------------------------------------------------------------------------
    const plug = (o, x, y, z, hex, a = 0) => o.at({ x, y, z, angle: a }, () => {
      o.box(0, 0, 0, 0.9, 0.6, 0.7, hex)
      for (const s of [-1, 1]) o.box(0.72, 0.2, s * 0.17, 0.6, 0.16, 0.14, '#eef2fb')
    })
    t.grows(() => {
      const big = { size: 0.26, step: 0.55, glow: 0.34 }
      cable(m, [SHELF[0] + 2.4, sy + 6.6, SHELF[1]], [-1.6, F + 6.2, HZ], GOLD, { sag: 0.9, ...big })
      cable(m, [DB[0] - 1.6, dy + 4.6, DB[1] + 0.4], [1.6, F + 6.2, HZ], DATA, { sag: 0.7, ...big })
      cable(m, [GLOBE[0] - 2, gy + 3.9, GLOBE[1]], [1.6, F + 4.1, HZ + 0.4], WEB, { sag: 1.1, ...big })
      cable(m, [GRAPH[0] - 0.8, cy + 0.8, GRAPH[1] - 0.8], [1.4, F + 2, HZ + 0.9], CODE, { sag: 0.5, ...big })
    }, 7)
    t.was((o) => {
      // One of them has got it, and it took the whole day.
      cable(o, [0.6, F + 1.8, 2.5], [DB[0] - 1.6, dy + 2.6, DB[1] + 1.4], DATA, { sag: 1.1, size: 0.24, glow: 0.3 })
      // The others have cables, too. They only end somewhere.
      const mess = [
        [[3.6, F + 0.9, 2], [5.6, top(5.6, 5.6) + 0.3, 5.6], '#b79bff', -0.5], [[-1.4, F + 0.3, -1.4], [2.4, F + 0.3, -0.4], '#ff8a62', -1.7], [[-4.4, F + 0.3, 0.2], [0.6, F + 0.3, -1.7], GOLD, -2.3],
        [[2.2, F + 0.3, -3.9], [-2.6, F + 0.3, -2.4], WEB, -1.9], [[-3, top(-3, 6.8) + 0.2, 6.8], [-0.6, F + 0.3, 4.6], CODE, -0.7],
      ]
      for (const [a, b, hex, sag] of mess) cable(o, a, b, hex, { sag, size: 0.22, step: 0.42 })
      plug(o, 5.8, top(5.8, 5.8) + 0.1, 5.7, '#b79bff', -0.6)
      plug(o, 2.6, F + 0.2, -0.4, '#ff8a62', 0.3)
      plug(o, 0.9, F + 0.2, -1.8, GOLD, 0.2)
      plug(o, -2.9, F + 0.2, -2.3, WEB, 3)
      plug(o, -3.3, top(-3.3, 7) + 0.1, 7, CODE, 2.6)
    })

    // ---- What comes from outside goes through here first -------------------------------------------------------------------------
    const BZ = 6.2,
      BY = F + 0.1,
      GATE = -5.3,
      FROM = -10.5,
      TO = -2.4
    t.grows(() => {
      m.box((FROM + TO) / 2, BY, BZ, TO - FROM + 0.8, 0.44, 1.7, '#5d688a')
      for (let i = 0; i <= 15; i++) m.box(TO + (i / 15) * (FROM - TO), BY + 0.4, BZ, 0.34, 0.16, 1.5, i & 1 ? '#8894b4' : '#a5b0cc', 'flat')
      for (const z of [-0.9, 0.9]) m.box((FROM + TO) / 2, BY + 0.2, BZ + z, TO - FROM + 0.8, 0.44, 0.16, '#dfe6f7')
      for (const x of [TO - 0.4, GATE, -8.3]) for (const z of [-0.6, 0.6]) {
        const y = top(x, BZ + z)
        m.box(x, y - 0.3, BZ + z, 0.3, BY - y + 0.4, 0.3, '#4b5675')
      }
      // The gate looks into everything.
      for (const s of [-1, 1]) m.box(GATE, BY + 0.2, BZ + s * 1.2, 1.3, 1.9, 0.5, '#eef2fb')
      m.box(GATE, BY + 2, BZ, 1.5, 0.66, 3, '#5bb7ff')
      m.box(GATE, BY + 0.6, BZ, 0.14, 1.5, 1.9, '#a8ffdf', 'flat', { glow: 0.5, air: true })
      for (const s of [-1, 1]) m.box(GATE + s * 0.78, BY + 2.18, BZ, 0.1, 0.3, 2.2, C.lime, 'flat', { glow: 0.7 })
      m.box(GATE, BY + 2.66, BZ + 0.9, 0.46, 0.5, 0.46, C.lime, 'flat', { glow: 1, group: 63 })
      // What is good lies there until somebody wants it.
      m.box(TO + 1.1, BY - 0.9, BZ, 1.7, 1.5, 1.9, '#8c5a3a', 'planks')
    }, 6)
    lamp(GATE + 1, BY + 2.4, BZ + 2, '#b8ffd8', 5, 0.7)
    // Boxes on their way. Behind the gate one can see what is in them. One of three is thrown out.
    const parcel = (o, x, y, z, s) => {
      o.box(x, y, z, s, s * 0.86, s, '#d8a671', 'planks')
      o.box(x, y + 0.02, z, s * 1.02, s * 0.88, s * 0.24, '#f3d6a8')
      text(o, '?', x, y + s * 0.16, z + s * 0.5, s * 0.11, DARK, { look: 'flat', deep: 0.06 })
    }
    const bad = (o, x, y, z, s) => {
      o.box(x, y, z, s, s, s, '#2a2136')
      for (const k of [-1, 1]) {
        o.box(x + k * s * 0.22, y + s * 0.5, z + s * 0.5, s * 0.2, s * 0.2, 0.08, '#ff4a4a', 'flat', { glow: 1 })
        o.box(x + k * s * 0.34, y + s, z, s * 0.18, s * 0.3, s * 0.18, '#2a2136')
      }
      o.box(x, y + s * 0.2, z + s * 0.5, s * 0.5, s * 0.1, 0.08, '#ff4a4a', 'flat', { glow: 0.8 })
    }
    for (const k of [0, 1, 2]) {
      t.grows(() => m.at({ group: 25 + k }, () => parcel(m, 0, 0, 0, 1.1)), 2)
      t.grows(() => m.at({ group: 28 + k }, () => (k === 1 ? bad(m, 0, 0, 0, 1) : cube(m, 0, 0, 0, 1, 1 + k * 2, { glow: 0.3 }))), 2)
    }
    // Before, they lie around, and one of them is open already.
    const OPEN = [-3.9, 6.3]
    t.was((o) => {
      for (const [x, z, s, a] of [[-6.3, 5.6, 1.5, 0.3], [-7.6, 4.6, 1.3, -0.4], [-6.6, 7, 1.1, 0.8], [-2.2, 8.2, 1.1, -0.2]]) o.at({ x, y: top(x, z), z, angle: a }, () => parcel(o, 0, 0, 0, s))
      o.at({ x: -6.4, y: top(-6.3, 5.6) + 1.3, z: 5.6, angle: -0.3 }, () => parcel(o, 0, 0, 0, 1.1))
      o.at({ x: OPEN[0], y: top(...OPEN), z: OPEN[1], angle: 0.1 }, () => {
        o.box(0, 0, 0, 1.6, 1, 1.5, '#d8a671', 'planks')
        o.box(0, 0.94, 0, 1.3, 0.1, 1.2, DARK)
        for (const s of [-1, 1]) o.box(s * 1.05, 0.86, 0, 0.8, 0.12, 1.4, '#e6bd88', 'planks', { turn: turn(Z, -s * 0.5) })
        for (let i = 0; i < 4; i++) o.box(Math.sin(i * 1.7) * 0.12, 1 + i * 0.3, 0, 0.5, 0.14, 0.5, '#c9cede')
      })
      o.at({ x: OPEN[0], y: top(...OPEN) + 2.2, z: OPEN[1], group: 31 }, () => bad(o, 0, 0, 0, 1.15))
    })
    t.alarm(OPEN[0], top(...OPEN) + 3, OPEN[1] + 1.5, '#ff5a5a', 4.5, 1.2)

    // ---- Sixty tools on one back -------------------------------------------------------------------------------------------------
    const BX = 3.9,
      QZ = 5.4,
      by = top(BX, QZ + 0.6)
    t.was((o) => o.at({ x: BX, y: by, z: QZ, group: 61 }, () => {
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
    const grey = '#dfe6f7'
    t.grows(() => m.at({ group: 62 }, () => {
      m.box(0, 0, 0, 1, 0.36, 0.8, '#eef2fb')
      m.box(0, 0.06, 0.42, 0.44, 0.22, 0.08, '#9fe8ff', 'flat', { glow: 0.9 })
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        m.box(a * 0.66, 0.24, b * 0.56, 0.34, 0.1, 0.14, '#4b5675')
        m.box(a * 0.86, 0.34, b * 0.6, 0.8, 0.06, 0.16, '#9fe8ff', 'flat', { glow: 0.3, turn: turn(Y, a * b) })
      }
      m.box(0, -0.5, 0, 0.08, 0.5, 0.08, DARK)
      m.box(0, -1.5, 0, 0.22, 0.8, 0.14, grey)
      for (const s of [-1, 1]) m.box(s * 0.18, -0.74, 0, 0.18, 0.4, 0.16, grey)
    }), 3)

    // ---- All around --------------------------------------------------------------------------------------------------------------
    post(t, -5.6, 2.6, { color: '#bfe6ff' })
    post(t, 1.9, 5.3, { color: '#bfe6ff' })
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
      { at: [-5, F + 0.15, 2.4], sign: 0, act: 'cheer', look: 1, then: { act: 'wave' } },
      { at: [1.8, F + 0.15, 3.9], sign: 1, act: 'stand', look: 1, then: { at: [1.5, F + 0.15, 4], act: 'cheer' } },
      { at: [4.9, F + 0.15, 2.3], sign: 2, act: 'ask', look: -1, then: { act: 'cheer' } },
      { at: [-2.3, top(-2.3, 6.9), 6.9], sign: 1, act: 'stand', look: -1, then: { at: [-7.2, top(-7.2, 4.1), 4.1], act: 'read', look: 1 } },
      { at: [-5.2, top(-5.2, 7.2), 7.2], sign: 2, act: 'argue', look: 1, then: { at: [-0.1, top(-0.1, 6.9), 6.9], act: 'wave' } },
      { at: [BX, top(BX, 6.5), 6.5], sign: 0, act: 'stand', look: 1, then: { at: [1.7, top(1.7, 6.9), 6.9], act: 'cheer' } },
      { at: [6.3, top(6.3, 5.7), 5.7], sign: 1, act: 'ask', look: -1, then: { at: [4.5, F + 0.15, -0.9], act: 'hammer', look: 1 } },
      { at: [-2.4, F + 0.2, -0.1], sign: 2, act: 'walk', path: [[-2.4, -0.1], [2.4, -0.3]], then: { act: 'carry', path: [[-4.4, -0.6], [-1.6, 0.6]], load: GOLD } },
    )
    t.spots.one = [-0.8, F + 3, 2.6]
    t.spots.gate = [-4.7, BY + 2.2, BZ]
    t.spots.pack = [BX, by + 3.6, QZ + 0.6]
    return {
      tower: [0, F + 8.6, HZ],
      beams: [...desks.map(([x, z]) => ({ at: [x, F + 3.5, z] })), { at: [SHELF[0], sy + 10.6, SHELF[1]] }, { at: [DB[0], dy + 9.4, DB[1]] }, { at: [GLOBE[0], gy + 6.8, GLOBE[1]] }, { at: [GRAPH[0], cy + 5.4, GRAPH[1]] }],
      moves: (s, on) => {
        const all = on > 0.985 ? 1 : 0,
          u = (s * 0.13) % 1,
          go = smooth(0.08, 0.42, u) - smooth(0.56, 0.9, u)
        const list = [
          [57, { turn: turn(Y, s * 0.6), pivot: [0, F + 9.9, HZ] }],
          [58, { turn: turn(Y, -s * 0.5), pivot: [0, F + 6.4, HZ] }],
          [59, { turn: turn(Y, s * 0.3), pivot: [GLOBE[0], gy + 3.9, GLOBE[1]] }],
          [60, { turn: turn(Y, s * 0.36), pivot: [GRAPH[0], cy, GRAPH[1]] }],
          [61, { turn: turn(Z, Math.sin(s * 1.3) * 0.05), pivot: [BX, by, QZ] }],
          // From the tower to the one who needs it, and back.
          [62, { move: [mix(1, 1.9, go), mix(F + 9.4, F + 3.1, go) + Math.sin(go * Math.PI) * 1.2 + Math.sin(s * 3) * 0.12, mix(HZ + 2.6, 7, go)], turn: turn(Z, Math.cos(u * TAU) * 0.06), size: all }],
          [63, { glow: s % 1.6 < 0.9 ? 1.2 : 0.3, pivot: [GATE, BY, BZ] }],
          [31, { move: [0, Math.abs(Math.sin(s * 3.4)) * 0.7, 0], turn: turn(Z, Math.sin(s * 3.4) * 0.24), pivot: [OPEN[0], top(...OPEN) + 2.2, OPEN[1]] }],
        ]
        for (const k of [0, 1, 2]) {
          // The belt. Behind the gate there is another thing at the same place.
          const v = (s * 0.11 + k / 3) % 1,
            x = mix(FROM, TO, v),
            over = x > GATE,
            out = k === 1 && over ? clamp((x - GATE) / 2.6) : 0,
            ends = clamp(Math.min(v * 12, (1 - v) * 12)),
            at = [out ? GATE + 0.3 + out * 1.6 : x, BY + 0.58 + (out ? Math.sin(out * 2.3) * 3.4 - out * out * 6 : 0), BZ + out * 4]
          list.push([25 + k, { move: at, size: all * (over ? 0 : ends) }])
          list.push([28 + k, { move: at, turn: out ? spin(turn(X, out * 7), turn(Z, -out * 4)) : undefined, size: all * (over ? (k === 1 ? 1 - smooth(0.7, 1, out) : ends) : 0) }])
        }
        return list
      },
    }
  },
})
