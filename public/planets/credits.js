/**
 * "Out of credits. At step 4 of 9." Somebody stops in the middle of a rocket, and the next one does not know what this
 * was going to be. When the work is handed over, the next one goes on, and it flies.
 */
Fl.plans.push({
  id: 'credits',
  face: 0,
  seed: 41,
  air: '#ff9d7d',
  heart: [0, 14, 2.4],
  // Where Fledgent comes down, and with what.
  help: { x: 7.4, z: 5.8, tool: 'coins' },
  // Craters.
  dig(x, y, z) {
    for (const [a, b, c, R] of [[7.6, -1.5, 9.4, 3.2], [-8.8, 1.2, 8, 2.6], [-2.4, -7.2, 9.4, 2.8], [10.8, 4, 3.4, 2.4], [-11.6, -2.6, 2.6, 3], [2.4, -3.2, 12.4, 1.9]]) if ((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 < R * R) return true
    return false
  },
  paint(t) {
    const soft = Fl.planet.hills(41)
    return (x, y, z, up) => {
      const n = soft(x * 0.17, y * 0.17, z * 0.17) * 0.7 + soft(x * 0.45, y * 0.45, z * 0.45) * 0.3
      if (up && y > 7.4) return n > 0.55 ? '#c7664c' : n > 0.42 ? '#b75843' : '#a74c3e'
      return n > 0.6 ? '#dd8a5e' : n > 0.48 ? '#b8553f' : n > 0.36 ? '#96423a' : '#6f3340'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, TAU, mix, clamp, smooth } = Fl.math,
      { C, X, Y, Z, dial, ring, scaffold, text, cable, post } = Fl.shapes
    const PAD = 12,
      RX = 0.6,
      RZ = -1.4

    // ---- The pad -----------------------------------------------------------------------------------------------------------
    m.disc(RX, PAD - 0.4, RZ, 5.4, 0.7, '#565f7c', 'stone', { cell: 0.8 })
    m.disc(RX, PAD + 0.3, RZ, 4.5, 0.4, '#7d849c', 'stone', { cell: 0.8 })
    ring(m, RX, PAD + 0.68, RZ, 3.9, 20, [0.7, 0.07, 0.6], (i) => (i & 1 ? C.gold : C.ink), { flat: true, look: 'flat' })
    const floor = PAD + 0.7
    // The tower. Nine steps, and a light for each.
    const TX = RX - 4.2,
      TZ = RZ - 1.2
    scaffold(m, TX, floor - 0.4, TZ, 1.7, 13.4, '#d8553f')
    for (const y of [3.4, 7, 10.6]) m.box(TX, floor + y, TZ, 2.3, 0.18, 2.3, '#e6bd82', 'planks')
    for (const y of [3.7, 7.3, 10.9]) m.box(TX + 1.7, floor + y, TZ + 0.5, 1.7, 0.26, 0.44, '#d8553f')
    m.at({ x: TX - 1.3, y: floor, z: TZ + 1.1, group: 40 }, () => m.box(1.3, 13.1, -1.1, 0.44, 0.5, 0.44, '#ff5a4a', 'flat', { glow: 0.9 }))
    const light = (pen, i, hex, glow) => pen.box(TX, floor + 0.7 + i * 1.34, TZ + 1.02, 0.66, 0.66, 0.24, hex, 'flat', { glow })
    for (let i = 0; i < 9; i++) m.box(TX, floor + 0.6 + i * 1.34, TZ + 0.9, 0.96, 0.86, 0.2, '#2b2740')
    for (let i = 0; i < 3; i++) light(m, i, '#c9f55c', 0.42)
    t.was((o) => {
      light(o, 3, '#ff5a4a', 0.9)
      for (let i = 4; i < 9; i++) light(o, i, '#4a5170', 0)
    })
    t.grows(() => {
      for (let i = 3; i < 9; i++) light(m, i, '#c9f55c', 0.42)
    }, 5)

    // ---- The rocket: four steps of it stand there ---------------------------------------------------------------------------
    const BASE = floor + 1.5,
      H = 0.6
    const layer = (i) => {
      const R = i < 2 ? 1.5 : i < 13 ? 1.85 : 1.85 - (i - 12) * 0.28,
        c = i === 3 || i === 11 ? C.coral : i > 12 ? (i & 1 ? '#ff8a6b' : C.coral) : i & 1 ? '#eef2fb' : C.white
      m.disc(RX, BASE + i * H, RZ, Math.max(0.34, R), H * 1.02, c, 'plain', { cell: 0.34, shine: 0.8 })
    }
    m.at({ group: 41 }, () => {
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + PI / 4,
          c = Math.cos(a),
          n = Math.sin(a)
        for (let i = 0; i < 4; i++) m.box(RX + c * (1.95 + i * 0.4), BASE - 0.6 - i * 0.16, RZ + n * (1.95 + i * 0.4), 0.56, 3 - i * 0.56, 0.4, i & 1 ? '#e2503f' : C.coral, 'plain', { turn: turn(Y, -a) })
      }
      m.disc(RX, BASE - 0.6, RZ, 1.1, 0.6, C.ink, 'plain', { cell: 0.34 })
      for (let i = 0; i < 6; i++) layer(i)
      // Everything after that lies around, in the order in which it was delivered.
      t.comes(() => {
        for (let i = 6; i < 18; i++) layer(i)
        dial(m, RX, BASE + 5.7, RZ + 1.85, 1, 0.34, C.navy, 'plain')
        dial(m, RX, BASE + 5.7, RZ + 1.97, 0.72, 0.28, '#bfe9ff', 'flat', { glow: 0.3 })
        m.disc(RX, BASE + 18 * H, RZ, 0.34, 0.8, C.lime, 'flat', { glow: 0.4, cell: 0.34 })
      }, (b) => {
        const i = Math.round((b.y - BASE) / H),
          pile = i % 3,
          [x, z] = [[6.2, 3.6], [3.4, 5.8], [7.4, 0.4]][pile]
        return [x + (b.x - RX) * 0.9, top(x, z) + 0.34 + Math.floor((i - 6) / 3) * 0.64, z + (b.z - RZ) * 0.9]
      }, { needs: 6 })
    })
    m.at({ group: 42 }, () => {
      for (const [i, c] of ['#fff6cf', '#ffd45c', '#ff9c42', '#ff6b3d'].entries()) m.disc(RX, BASE - 1.3 - i * 0.7, RZ, 1 - i * 0.2, 0.72, c, 'flat', { glow: 0.95, air: true, cell: 0.34 })
    })
    lamp(RX + 1, floor + 2, RZ + 4, '#ffb45c', 8, 0.9)
    lamp(RX - 1, floor + 9, RZ + 4, '#ffd9b0', 8, 0.5)
    t.alarm(TX + 0.6, floor + 5, TZ + 2, '#ff4a3a', 7, 1.3)

    // ---- How much is left ---------------------------------------------------------------------------------------------------
    const GX = -7.1,
      GZ = 3.2,
      gy = top(GX, GZ)
    m.at({ x: GX, y: gy, z: GZ, angle: 0.4 }, () => {
      m.box(0, -0.4, 0, 3.2, 0.9, 1.9, '#565f7c', 'stone')
      m.box(0, 0.5, 0, 2.5, 7.1, 1, '#262c44')
      m.box(0, 7.6, 0, 1.2, 0.5, 0.8, '#9aa0b4')
      for (let i = 0; i < 8; i++) m.box(0, 0.86 + i * 0.8, 0.5, 1.9, 0.62, 0.14, '#3d4666')
    })
    t.was((o) => o.at({ x: GX, y: gy, z: GZ, angle: 0.4 }, () => o.box(0, 0.86, 0.6, 1.9, 0.62, 0.14, '#ff5a4a', 'flat', { glow: 0.8 })))
    t.alarm(GX + 0.8, gy + 1.5, GZ + 1.6, '#ff4a3a', 4.5, 1)
    t.grows(() => m.at({ x: GX, y: gy, z: GZ, angle: 0.4 }, () => {
      for (let i = 0; i < 7; i++) m.box(0, 0.86 + i * 0.8, 0.6, 1.9, 0.62, 0.14, i < 2 ? '#8fe05a' : '#c9f55c', 'flat', { glow: 0.34 })
    }), 6)
    lamp(GX + 1, gy + 4, GZ + 2, '#c9f55c', 5, 0.5)
    t.grows(() => cable(m, [GX + 0.4, gy + 7.9, GZ - 0.3], [TX - 0.6, floor + 11.4, TZ], '#c9f55c', { sag: 1.6, glow: 0.34, air: true }), 7)

    // ---- Who has gone to bed --------------------------------------------------------------------------------------------------
    const tent = (x, z, angle, hex, pale) => {
      const y = top(x, z)
      m.at({ x, y, z, angle }, () => {
        for (let i = 0; i < 5; i++) m.box(0, i * 0.44, 0, 2.9 - i * 0.6, 0.46, 2.7, i & 1 ? pale : hex)
        m.box(0, 0, 1.32, 0.9, 1.3, 0.14, '#3b2c40')
        m.box(0, 2.2, 0, 0.14, 0.7, 0.14, '#fff6e2')
      })
    }
    tent(-4.9, 6.3, 0.3, '#ff8a62', '#ffb08e')
    // ---- Tanks ------------------------------------------------------------------------------------------------------------
    for (const [x, z, h, c] of [[6.4, -4.4, 3.4, '#e9edf7'], [4.3, -6.4, 2.8, '#dfe5f2'], [7.8, -2, 2.2, '#e9edf7']]) {
      const y = top(x, z)
      m.disc(x, y - 0.3, z, 1.2, 0.5, '#565f7c', 'stone', { cell: 0.4 })
      m.disc(x, y + 0.2, z, 1, h, c, 'plain', { cell: 0.34, shine: 0.8 })
      m.disc(x, y + 0.2 + h * 0.5, z, 1.04, 0.4, C.coral, 'plain', { cell: 0.34 })
      m.disc(x, y + 0.2 + h, z, 0.7, 0.3, '#c4cbdc', 'plain', { cell: 0.34 })
    }
    // A crane that holds the next part since this morning.
    const CX = 5.6,
      CZ = -3.2,
      cy = top(CX, CZ)
    for (let i = 0; i < 14; i++) for (const [a, b] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) m.box(CX + a, cy + i * 0.9, CZ + b, 0.15, 0.91, 0.15, i % 2 ? '#ffc84a' : '#f0b53a')
    for (let i = 0; i < 14; i++) m.box(CX, cy + i * 0.9, CZ, 0.7, 0.1, 0.7, '#ffc84a')
    m.at({ x: CX, y: cy + 12.6, z: CZ, group: 43 }, () => {
      m.box(0, 0, 0, 1, 0.9, 1, '#ffc84a')
      for (let i = 0; i < 8; i++) m.box(-0.9 - i * 0.66, 0.5, 0, 0.67, 0.2, 0.3, i & 1 ? '#ffc84a' : '#fff1cf')
      for (let i = 0; i < 3; i++) m.box(0.9 + i * 0.6, 0.5, 0, 0.6, 0.2, 0.3, '#ffc84a')
      m.box(2.4, -0.1, 0, 0.9, 0.9, 0.9, '#5d6480')
      m.box(-4.7, -2.1, 0, 0.07, 2.6, 0.07, '#e9e4f0')
      m.disc(-4.7, -2.9, 0, 1.1, 0.8, '#eef2fb', 'plain', { cell: 0.34 })
    })

    // ---- All around -------------------------------------------------------------------------------------------------------
    const rocks = ['#dd8a5e', '#96423a', '#c7664c', '#6f3340']
    for (const [x, z, s] of [[-8.6, -1.4, 1.4], [-7.4, -5.2, 1.1], [1, 7.6, 0.8], [8.6, 2.6, 1], [-1.8, 8.4, 0.7], [0.4, -8.6, 1.3]])
      for (let i = 0; i < 3; i++) m.box(x + (r() - 0.5) * s, top(x, z) - 0.3, z + (r() - 0.5) * s, s * (0.6 + r() * 0.5), s * (0.7 + r() * 0.9), s * (0.6 + r() * 0.5), r.pick(rocks), 'rock', { turn: turn(Y, r() * 3) })
    post(t, -2.2, 7.2, { color: '#ffb766' })
    post(t, 2, 7.4, { color: '#ffb766' })
    post(t, 8, 3, { color: '#ffb766' })
    t.scatter(30, (pen) => {
      const s = 0.6 + r() * 0.9
      for (let i = 0; i < 2; i++) pen.box((r() - 0.5) * s, 0, (r() - 0.5) * s, s * (0.7 + r() * 0.5), s * (0.6 + r()), s, r.pick(rocks), 'rock', { turn: turn(Y, r() * 3) })
    })
    void X
    void Z
    void text

    t.crew.push(
      { at: [-3.2, top(-3.2, 5), 5], sign: 0, act: 'sleep', then: { act: 'sleep' } },
      { at: [-6.2, top(-6.2, 5), 5], sign: 0, act: 'sleep', then: { act: 'sleep' } },
      { at: [-2, floor, 2.2], sign: 0, act: 'sleep', then: { at: [-3.6, top(-3.6, 7), 7], act: 'sleep' } },
      { at: [2.7, floor, 2.3], sign: 1, act: 'ask', look: -1, then: { at: [2.5, floor, 1.9], act: 'hammer', look: -1 } },
      { at: [4.8, top(4.8, 3.6), 3.6], sign: 1, act: 'ask', look: 1, then: { act: 'carry', path: [[4.8, 3.6], [3, 1.6]], load: '#eef2fb' } },
      { at: [1.2, top(1.2, 6), 6], sign: 1, act: 'walk', path: [[1.2, 6], [3.4, 7.6]], then: { at: [-0.8, floor, 2.3], act: 'cheer' } },
      { at: [6.8, top(6.8, 5), 5], sign: 2, act: 'stand', look: -1, then: { at: [3.4, top(3.4, 5.6), 5.6], act: 'wave' } },
    )
    t.spots.stop = [TX + 1, floor + 5.4, TZ + 1.6]
    t.spots.next = [4, top(4, 4.6) + 3, 4.4]
    t.spots.limit = [GX, gy + 6, GZ]
    const LAP = 21
    /** How high it is: it stands, it starts, it is gone for a while, and it lands again. */
    let ahead = 0
    const lap = (s) => (s + ahead) % LAP
    const fly = (s) => {
      const k = lap(s)
      return k < 5 ? 0 : k < 9.4 ? 46 * ((k - 5) / 4.4) ** 2.4 : k < 14 ? 46 : k < 18 ? 46 * (1 - (k - 14) / 4) ** 2.2 : 0
    }
    // It has two small moons again: what is left of each plan, in gold.
    for (const [g, far, s] of [[80, 17.4, 1.5], [81, 20.6, 1.1]])
      t.grows(() => m.at({ group: g, x: far }, () => {
        dial(m, 0, 0, 0, s, 0.5, '#ffc84a', 'plain', { cell: 0.3, shine: 1 })
        for (const k of [-1, 1]) dial(m, 0, 0, k * 0.28, s * 0.72, 0.1, '#ffe08a', 'plain', { cell: 0.3, shine: 1, glow: 0.2 })
        for (const k of [-1, 1]) m.box(0, -s * 0.34, k * 0.36, s * 0.26, s * 0.68, 0.1, '#c98a2a', 'flat')
      }), 6)
    return {
      fly,
      /** Somebody does not want to wait for the next start. */
      launch: (s) => (ahead = (LAP + 3.6 - (s % LAP)) % LAP),
      pad: [RX, BASE - 1, RZ],
      moves: (s, on) => {
        const k = lap(s),
          up = on > 0.99 ? fly(s) : 0,
          burns = on > 0.99 && ((k > 4 && k < 9.4) || (k > 14 && k < 18.2))
        return [
          [80, { turn: spin(turn(Z, 0.2), turn(Y, s * 0.36)) }],
          [81, { turn: spin(turn(X, 0.24), turn(Y, s * 0.27 + 2.4)) }],
          [40, { glow: s % 1.2 < 0.5 ? 1.3 : 0.06 }],
          [41, { move: [burns ? Math.sin(s * 47) * 0.03 : 0, up, 0], size: up > 45.5 ? 0 : 1 }],
          [42, { move: [0, up, 0], size: burns ? 1.3 + Math.sin(s * 31) * 0.2 : 0, pivot: [RX, BASE - 0.6, RZ] }],
          [43, { turn: turn(Y, on > 0.99 ? mix(-0.4, 1, smooth(0, 1, clamp(Math.sin(s * 0.2) * 0.5 + 0.5))) : -0.42 + Math.sin(s * 0.7) * 0.02), pivot: [CX, 0, CZ] }],
        ]
      },
    }
  },
})
