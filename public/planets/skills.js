/**
 * "Only one of them can do it." One client has the release skill, the next one does it by hand, and somebody opens boxes
 * from the internet. When skills belong to the project, there is one market for all of them: everything is checked
 * before it comes in, and what one of them can do, all can do.
 */
Fl.plans.push({
  id: 'skills',
  face: 0.1,
  seed: 71,
  air: '#ffb9a8',
  heart: [0, 14, 1.2],
  paint(t) {
    const soft = Fl.planet.hills(71)
    return (x, y, z, up) => {
      const n = soft(x * 0.15, y * 0.15, z * 0.15) * 0.7 + soft(x * 0.4, y * 0.4, z * 0.4) * 0.3
      if (up && y > 7.4) return n > 0.56 ? '#ffe2c6' : n > 0.43 ? '#ffd0ae' : '#fbbd9c'
      // Thick clouds that are pulled around it.
      const swirl = Math.sin(y * 0.7 + n * 8 + Math.sin(x * 0.18) * 1.4)
      return n > 0.66 ? '#fff0df' : swirl > 0.5 ? '#ffd3b4' : swirl > -0.1 ? '#f7a99a' : swirl > -0.62 ? '#e98792' : '#cf6a86'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, mix, clamp, smooth } = Fl.math,
      { C, X, Y, Z, text, tree, post, awning } = Fl.shapes
    const WHO = ['#ff8a62', '#b9ea4e', '#b79bff'],
      KINDS = ['#ffc84a', '#5bb7ff', '#c9f55c', '#ff7a8f', '#79e2c1', '#a57bff'],
      DARK = '#3b2a4a',
      F = 12
    /** What somebody can do is in a cube: one color for each skill, and a small mark on its front. */
    const cube = (o, x, y, z, s, k, more = {}) => {
      o.box(x, y, z, s, s, s, KINDS[k % 6], 'plain', { shine: 1, glow: 0.14, ...more })
      o.box(x, y + s * 0.2, z + s * 0.5, s * 0.66, s * 0.6, s * 0.08, '#ffffff', 'flat', { glow: 0.25, ...more })
      for (const [a, b] of [[[0.1, 0.5], [0, 0.38], [-0.1, 0.26]], [[-0.14, 0.5], [0.14, 0.5], [0, 0.3]], [[-0.14, 0.34], [0, 0.34], [0.14, 0.5]], [[0, 0.52], [0, 0.4], [0, 0.28]], [[-0.14, 0.3], [0, 0.42], [0.14, 0.54]], [[-0.12, 0.5], [0.12, 0.5], [0.12, 0.3]]][k % 6]) o.box(x + a * s, y + b * s, z + s * 0.56, s * 0.17, s * 0.15, s * 0.08, DARK, 'flat', more)
    }

    // ---- The market --------------------------------------------------------------------------------------------------------
    const MZ = -3.9
    m.disc(0, F - 0.3, -0.8, 7.3, 0.5, '#e8d3c6', 'stone', { cell: 0.8 })
    m.box(0, F - 0.1, MZ, 11, 0.7, 4.4, '#d3b8b4', 'stone')
    const low = F + 0.6
    t.grows(() => {
      m.box(0, low, MZ - 1.1, 10, 8.9, 1.1, '#d95f78')
      m.box(0, low + 0.2, MZ - 0.5, 9, 8.5, 0.16, '#5b2c4c')
      for (const s of [-1, 1]) {
        m.box(s * 4.75, low, MZ, 0.6, 8.9, 3.2, '#ef8293')
        m.box(s * 4.75, low, MZ + 1.66, 0.8, 9.1, 0.3, '#fff1e6')
      }
      m.box(0, low, MZ, 9, 1.5, 3, '#ef8293')
      m.box(0, low + 0.3, MZ + 1.56, 3.4, 0.9, 0.16, DARK)
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.box(s * (2.5 + i * 0.6), low + 0.56, MZ + 1.56, 0.36, 0.36, 0.14, KINDS[(i + (s > 0 ? 3 : 0)) % 6], 'flat', { glow: 0.5 })
      for (const y of [1.5, 3.9, 6.3]) m.box(0, low + y, MZ + 0.4, 8.9, 0.22, 2.2, '#fff1e6')
      m.box(0, low + 8.8, MZ - 0.1, 10.6, 0.6, 3.8, '#ef8293')
      m.at({ z: MZ + 1.9 }, () => awning(m, low + 9, 0.2, 10.4, '#ff7a8f', 1.5))
      // Somebody has written what there is, with light.
      m.box(0, low + 9.4, MZ + 0.4, 5.6, 2.1, 0.5, DARK)
      for (let i = 0; i < 12; i++) for (const y of [9.42, 11.3]) m.box(-2.53 + i * 0.46, low + y, MZ + 0.68, 0.2, 0.2, 0.1, C.warm, 'flat', { glow: 0.9 })
      for (const k of [0, 1, 2]) cube(m, -1.5 + k * 1.5, low + 9.92, MZ + 0.6, 1, k * 2, { glow: 0.4 })
    }, 8)
    // Fifteen cubes fly in from everywhere.
    t.comes(
      () => {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) cube(m, -3.5 + i * 1.75, low + 1.72 + j * 2.4, MZ + 0.4, 1.24, i * 2 + j)
      },
      (b) => {
        // All parts of a cube stay together on their way.
        const i = Math.round((b.x + 3.5) / 1.75),
          j = Math.round((b.y - low - 2.3) / 2.4),
          k = i + j * 5,
          a = 0.5 + k * 2.4,
          far = 13.4 + ((k * 7) % 5) * 1.1,
          home = [-3.5 + i * 1.75, low + 2.34 + j * 2.4, MZ + 0.4]
        return [Math.sin(a) * far + b.x - home[0], 4 + ((k * 5) % 9) * 1.5 + b.y - home[1], Math.cos(a) * far * 0.8 + b.z - home[2]]
      },
      { needs: 9 },
    )
    lamp(-3, low + 5, MZ + 3.2, '#ffd0c0', 8, 0.6)
    lamp(3, low + 5, MZ + 3.2, '#ffd0c0', 8, 0.6)
    // Before, there is only a sign that points everywhere.
    t.was((o) => {
      o.box(0, low - 0.2, MZ + 0.6, 0.5, 7.4, 0.5, '#8c5534', 'planks')
      for (const [y, a, w, hex] of [[6, 0.5, 3.6, '#ffc84a'], [4.5, -0.7, 3.2, '#ff8f9f'], [3, 0.2, 3.9, '#8fd8ff']])
        o.at({ x: 0, y: low + y, z: MZ + 0.9, angle: a }, () => {
          o.box(Math.sign(a) * 1.2, 0, 0, w, 1, 0.24, hex, 'planks')
          o.box(Math.sign(a) * (1.2 + w / 2 + 0.2), 0.25, 0, 0.5, 0.5, 0.24, hex, 'planks')
          for (const k of [-0.8, 0, 0.8]) o.box(Math.sign(a) * 1.2 + k, 0.4, 0.16, 0.5, 0.18, 0.08, '#ffffff', 'flat')
        })
      o.at({ x: 0, y: low + 7.5, z: MZ + 0.6 }, () => text(o, '?', 0, 0, 0, 0.42, '#ffe27a', { glow: 0.6, look: 'flat' }))
    })

    // ---- One workbench for each of them -------------------------------------------------------------------------------------
    const benches = [[-6.7, 1.9, 0.5], [6.7, 1.7, -0.5], [0, 3.4, 0]]
    const bench = ([x, z, angle], k, draw) => m.at({ x, y: top(x, z), z, angle }, draw)
    benches.forEach((b, k) => {
      bench(b, k, () => {
        m.box(0, -0.4, 0, 4, 0.6, 2, '#d3b8b4', 'stone')
        m.box(0, 0.2, 0, 3.5, 1.3, 1.3, '#8c5a6a', 'planks')
        m.box(0, 1.5, 0, 3.9, 0.26, 1.7, '#fff1e6', 'planks')
        m.box(0, 0.5, 0.68, 3.1, 0.5, 0.1, WHO[k], 'flat', { glow: 0.14 })
        for (const s of [-1, 0, 1]) m.box(s * 1.18, 1.76, 0, 1.02, 0.12, 1.02, DARK)
      })
    })
    // The release skill lies on one of them, and only there.
    bench(benches[0], 0, () => cube(m, -1.18, 1.88, 0, 0.94, 0, { glow: 0.3 }))
    t.was((o) => {
      for (const [x, z, angle] of benches.slice(1)) o.at({ x, y: top(x, z), z, angle }, () => text(o, '?', -1.18, 1.9, 0, 0.17, '#ffb65c', { glow: 0.5, look: 'flat' }))
    })
    t.grows(() => {
      benches.forEach((b, k) => bench(b, k, () => {
        for (const i of [0, 1, 2]) if (i || k) cube(m, -1.18 + i * 1.18, 1.88, 0, 0.94, i * 2, { glow: 0.3 })
      }))
    }, 5)
    for (const [x, z] of benches) lamp(x * 0.94, top(x, z) + 3.4, z + 1.2, '#ffe0c0', 5, 0.5)

    // ---- From the market to everybody ----------------------------------------------------------------------------------------
    const ways = [
      [[-5.2, low + 5.2, MZ + 0.6], [-7, low + 5.6, -1.6], [-7.3, low + 4.2, 0.6], [-6.7, top(-6.7, 1.9) + 2.9, 1.9]],
      [[5.2, low + 5.2, MZ + 0.6], [7, low + 5.6, -1.8], [7.3, low + 4.2, 0.4], [6.7, top(6.7, 1.7) + 2.9, 1.7]],
      [[0, low + 0.7, MZ + 1.9], [0, low + 1.5, -0.6], [0, low + 2.4, 1.6], [0, top(0, 3.4) + 2.9, 3.4]],
    ]
    /** The place after this part of a way, softly through its corners. */
    const along = (way, u) => {
      const k = clamp(u) * (way.length - 1),
        i = Math.min(way.length - 2, Math.floor(k)),
        f = k - i,
        at = (n) => way[clamp(n, 0, way.length - 1)]
      return [0, 1, 2].map((c) => {
        const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]]
        return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3)
      })
    }
    t.grows(() => {
      for (const way of ways)
        for (let i = 0; i <= 8; i++) {
          const a = along(way, i / 8),
            b = along(way, Math.min(1, i / 8 + 0.02)),
            c = along(way, Math.max(0, i / 8 - 0.02)),
            q = turn(Y, Math.atan2(b[0] - c[0], b[2] - c[2]))
          // A hoop, and the cubes fly through all of them.
          for (const [dx, dy, w, h] of [[-0.72, 0, 0.16, 1.44], [0.72, 0, 0.16, 1.44], [0, 1.36, 1.6, 0.16], [0, -0.08, 1.6, 0.16]])
            m.box(a[0] + dx * Math.cos(2 * Math.atan2(q[1], q[3])), a[1] + dy, a[2] - dx * Math.sin(2 * Math.atan2(q[1], q[3])), w, h, 0.2, i % 2 ? '#fff1e6' : '#ffc84a', 'plain', { turn: q, air: true, glow: 0.12 })
        }
    }, 6)
    // What travels there: one cube for each way.
    for (const k of [0, 1, 2]) t.grows(() => m.at({ group: 21 + k }, () => cube(m, 0, 0, 0, 0.84, k * 2, { glow: 0.4 })), 2)

    // ---- Does it help? --------------------------------------------------------------------------------------------------------
    const GX = -3.7,
      GZ = 6.2,
      gy = top(GX, GZ)
    m.at({ x: GX, y: gy, z: GZ, angle: 0.24 }, () => m.box(0, -0.4, 0, 3.5, 0.7, 2, '#d3b8b4', 'stone'))
    t.was((o) => o.at({ x: GX, y: gy, z: GZ, angle: 0.24 }, () => {
      // A very beautiful box. That is all one knows about it.
      o.box(0, 0.3, 0, 2.1, 1.6, 1.5, '#ffc84a', 'plain', { shine: 1 })
      o.box(0, 1.9, 0, 2.3, 0.3, 1.7, '#ffe08a', 'plain', { shine: 1 })
      o.box(0, 0.3, 0.02, 0.4, 1.9, 1.56, '#ff7a8f')
      for (const s of [-1, 1]) o.box(s * 0.44, 2.2, 0, 0.7, 0.44, 0.4, '#ff7a8f', 'plain', { turn: turn(Z, s * 0.5) })
      for (const [x, y] of [[-0.7, 0.6], [0.7, 0.6], [-0.7, 1.2], [0.7, 1.2]]) {
        o.box(x, y + 0.13, 0.78, 0.42, 0.14, 0.08, '#ffffff', 'flat', { glow: 0.5 })
        o.box(x, y, 0.78, 0.14, 0.4, 0.08, '#ffffff', 'flat', { glow: 0.5 })
      }
    }))
    // Two bars: how well it goes without it, and with it.
    t.grows(() => m.at({ x: GX, y: gy, z: GZ, angle: 0.24 }, () => {
      for (const s of [-1, 1]) m.box(s * 1.5, 0.3, 0, 0.24, 4.2, 0.24, '#8c5a6a', 'planks')
      m.box(0, 1, 0, 3.3, 3.5, 0.3, DARK)
      m.box(-1.05, 1.3, 0.2, 0.6, 1, 0.14, '#9a8fae', 'flat', { glow: 0.1 })
      m.box(-0.3, 1.3, 0.2, 0.6, 2.5, 0.14, C.lime, 'flat', { glow: 0.24 })
      m.box(-0.66, 1.14, 0.2, 1.8, 0.12, 0.14, '#fff1e6', 'flat', { glow: 0.2 })
      for (const [j, row] of ['.###.', '##.##', '##.##', '#####', '##.##', '##.##'].entries()) for (let i = 0; i < 5; i++) if (row[i] === '#') m.box(0.5 + i * 0.22, 1.5 + (5 - j) * 0.3, 0.22, 0.222, 0.302, 0.14, C.lime, 'flat', { glow: 0.24 })
      m.box(0, 4.5, 0, 3.7, 0.3, 0.6, '#ef8293')
    }), 5)
    lamp(GX + 0.4, gy + 2.6, GZ + 2, '#e6ffc0', 4.5, 0.6)

    // ---- What comes from outside goes through here first -----------------------------------------------------------------------
    const BZ = 6.3,
      BY = F + 0.2,
      GATE = 5.4,
      FROM = 10.6,
      TO = 2.5
    t.grows(() => {
      m.box((FROM + TO) / 2, BY, BZ, FROM - TO + 0.8, 0.44, 1.7, '#5d5570')
      for (let i = 0; i <= 15; i++) m.box(TO + (i / 15) * (FROM - TO), BY + 0.4, BZ, 0.34, 0.16, 1.5, i & 1 ? '#8d86a3' : '#a59dba', 'flat')
      for (const z of [-0.9, 0.9]) m.box((FROM + TO) / 2, BY + 0.2, BZ + z, FROM - TO + 0.8, 0.44, 0.16, '#fff1e6')
      for (const x of [TO + 0.4, GATE, 8.4]) for (const z of [-0.6, 0.6]) {
        const y = top(x, BZ + z)
        m.box(x, y - 0.3, BZ + z, 0.3, BY - y + 0.4, 0.3, '#5d5570')
      }
      // The gate looks into everything.
      for (const s of [-1, 1]) m.box(GATE, BY + 0.2, BZ + s * 1.3, 1.5, 3.5, 0.6, '#fff1e6')
      m.box(GATE, BY + 3.6, BZ, 1.7, 0.8, 3.3, '#ef8293')
      m.box(GATE, BY + 0.7, BZ, 0.14, 2.9, 2, '#a8ffdf', 'flat', { glow: 0.5, air: true })
      for (const s of [-1, 1]) m.box(GATE + s * 0.88, BY + 3.84, BZ, 0.1, 0.34, 2.4, C.lime, 'flat', { glow: 0.7 })
      m.box(GATE, BY + 4.4, BZ + 0.9, 0.5, 0.6, 0.5, C.lime, 'flat', { glow: 1, group: 24 })
      // What is good lies there until somebody wants it.
      m.box(TO - 1.1, BY - 0.9, BZ, 1.7, 1.5, 1.9, '#8c5a6a', 'planks')
    }, 6)
    lamp(GATE - 1, BY + 2.4, BZ + 2, '#b8ffd8', 5, 0.7)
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
    t.was((o) => {
      for (const [x, z, s, a] of [[5.6, 6.1, 1.5, 0.3], [7.1, 5.2, 1.3, -0.4], [6.9, 6.8, 1.1, 0.8], [3.9, 7.8, 1.1, -0.2]]) o.at({ x, y: top(x, z), z, angle: a }, () => parcel(o, 0, 0, 0, s))
      o.at({ x: 5.7, y: top(5.6, 6.1) + 1.3, z: 6.1, angle: -0.3 }, () => parcel(o, 0, 0, 0, 1.1))
      o.at({ x: 3.1, y: top(3.1, 6.6), z: 6.4, angle: 0.1 }, () => {
        o.box(0, 0, 0, 1.6, 1, 1.5, '#d8a671', 'planks')
        o.box(0, 0.94, 0, 1.3, 0.1, 1.2, DARK)
        for (const s of [-1, 1]) o.box(s * 1.05, 0.86, 0, 0.8, 0.12, 1.4, '#e6bd88', 'planks', { turn: turn(Z, -s * 0.5) })
        for (let i = 0; i < 4; i++) o.box(Math.sin(i * 1.7) * 0.12, 1 + i * 0.3, 0, 0.5, 0.14, 0.5, '#c9cede')
      })
      o.at({ x: 3.1, y: top(3.1, 6.6) + 2.2, z: 6.4, group: 31 }, () => bad(o, 0, 0, 0, 1.15))
    })
    t.alarm(3.2, top(3.1, 6.6) + 3, 7.9, '#ff5a5a', 4.5, 1.2)

    // ---- All around -------------------------------------------------------------------------------------------------------------
    const candy = ['#fff6f2', '#ffd9e6', '#ffb9d2']
    for (const [x, z, s, k] of [[-8.4, -2, 1, 'round'], [8.5, -1.6, 1, 'round'], [-6.9, -6, 1.2, 'round'], [7, -5.9, 1.2, 'round'], [-7.4, 5, 0.75, 'round'], [-1.1, 8.6, 0.6, 'round'], [9, 3.4, 0.7, 'round']]) tree(m, x, top(x, z) - 0.1, z, { size: s, kind: k, leaves: candy, wood: '#8c5a6a' })
    post(t, -2.6, 2.2, {})
    post(t, 2.7, 2.2, {})
    t.scatter(28, (pen, i) => (i % 4 ? tree(pen, 0, 0, 0, { size: 0.65 + r() * 0.6, leaves: candy, wood: '#8c5a6a' }) : pen.box(0, 0, 0, 1 + r(), 0.9 + r() * 1.2, 1, r.pick(['#fff0df', '#e98792', '#cf6a86']), 'rock', { turn: turn(Y, r() * 3) })))

    t.crew.push(
      { at: [-8.5, top(-8.5, 3.1), 3.1], sign: 0, act: 'cheer', look: 1, then: { act: 'wave' } },
      { at: [4.6, top(4.6, 2.9), 2.9], sign: 1, act: 'ask', look: -1, then: { at: [5, top(5, 3), 3], act: 'hammer', look: 1 } },
      { at: [1.9, top(1.9, 4.9), 4.9], sign: 2, act: 'hammer', look: -1, then: { at: [2.4, top(2.4, 4.3), 4.3], act: 'cheer' } },
      { at: [4.4, top(4.4, 7.5), 7.5], sign: 1, act: 'stand', look: -1, then: { at: [7.3, top(7.3, 4.2), 4.2], act: 'read', look: -1 } },
      { at: [-5.9, top(-5.9, 6.5), 6.5], sign: 2, act: 'argue', look: 1, then: { act: 'cheer' } },
      { at: [-1.6, top(-1.6, 6.6), 6.6], sign: 0, act: 'argue', look: -1, then: { act: 'read', look: -1 } },
      { at: [1.4, top(1.4, 7.4), 7.4], sign: 0, act: 'stand', look: 1, then: { at: [0.7, top(0.7, 6.4), 6.4], act: 'carry', path: [[0.7, 6.4], [-1.4, 4.9]], load: '#5bb7ff' } },
      { at: [-2.6, F + 0.2, -0.2], sign: 2, act: 'walk', path: [[-2.6, -0.2], [2.6, -0.3]], then: { act: 'walk', path: [[-3.4, 0], [3.4, 0]] } },
    )
    t.spots.one = [-6.7, top(-6.7, 1.9) + 3.2, 2]
    t.spots.stars = [GX, gy + 3, GZ]
    t.spots.gate = [4.6, BY + 2.2, BZ]
    void PI
    void X
    void mix
    return {
      moves: (s, on) => {
        const all = on > 0.985 ? 1 : 0,
          list = [[24, { glow: s % 1.6 < 0.9 ? 1.2 : 0.3, pivot: [GATE, BY, BZ] }], [31, { move: [0, Math.abs(Math.sin(s * 3.4)) * 0.7, 0], turn: turn(Z, Math.sin(s * 3.4) * 0.24), pivot: [3.1, top(3.1, 6.6) + 2.2, 6.4] }]]
        for (const k of [0, 1, 2]) {
          const u = (s * 0.26 + k * 0.37) % 1,
            p = along(ways[k], u)
          list.push([21 + k, { move: [p[0], p[1] + 0.26, p[2]], turn: turn(Y, s * 1.6 + k), size: all * clamp(Math.min(u * 9, (1 - u) * 9)) }])
          // The belt. Behind the gate there is another thing at the same place.
          const v = (s * 0.11 + k / 3) % 1,
            x = mix(FROM, TO, v),
            over = x < GATE,
            out = k === 1 && over ? clamp((GATE - x) / 2.6) : 0,
            ends = clamp(Math.min(v * 12, (1 - v) * 12)),
            at = [out ? GATE - 0.3 - out * 1.6 : x, BY + 0.58 + (out ? Math.sin(out * 2.3) * 3.4 - out * out * 6 : 0), BZ + out * 4]
          list.push([25 + k, { move: at, size: all * (over ? 0 : ends) }])
          list.push([28 + k, { move: at, turn: out ? spin(turn(X, out * 7), turn(Z, out * 4)) : undefined, size: all * (over ? (k === 1 ? 1 - smooth(0.7, 1, out) : ends) : 0) }])
        }
        return list
      },
    }
  },
})
