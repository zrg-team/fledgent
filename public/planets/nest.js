/**
 * "Day 100. Still a beginner." An agent reads everything and learns nothing from it, and one of them has to be the
 * writer, the builder and the tester. When it can learn, what comes in is drafted and tested, only what helps stays, and
 * everybody gets the work that they are good at. So the egg opens, and it flies. The pink one, like the morning.
 */
Fl.plans.push({
  id: 'nest',
  face: 0.05,
  seed: 71,
  air: '#ffb9a8',
  heart: [0, 14, 1.2],
  // Where Fledgent comes down, and with what.
  help: { x: -7.3, z: -0.8, y: 5.4, tool: 'flask' },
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
      { turn, TAU, mix, clamp, smooth } = Fl.math,
      { C, Y, Z, text, tree, post, dial } = Fl.shapes
    const DARK = '#3b2a4a',
      STRAW = ['#e0ad5c', '#c08a3e', '#f0cb84', '#96642f'],
      MINT = '#85f4c0',
      VIOLET = '#a59cff',
      ORANGE = '#ffb86b',
      LIME = '#d5ff67',
      F = 12,
      NX = -0.6,
      NZ = -2.2

    // ---- The nest ------------------------------------------------------------------------------------------------------------
    m.disc(NX, F - 0.5, NZ, 5.6, 0.9, '#e8d3c6', 'stone', { cell: 0.8 })
    m.disc(NX, F + 0.3, NZ, 4.4, 0.9, STRAW[3], 'planks', { cell: 0.7 })
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * TAU * 3 + r() * 0.2,
        row = Math.floor(i / 32),
        far = 4.1 + row * 0.24 + r() * 0.7
      m.box(NX + Math.sin(a) * far, F + 0.25 + row * 0.72 + r() * 0.3, NZ + Math.cos(a) * far, 2.4 + r() * 1.5, 0.34, 0.34, STRAW[i % 4], 'planks', { turn: Fl.math.spin(turn(Y, a + (r() - 0.5) * 0.7), turn(Z, (r() - 0.5) * 0.5)) })
    }

    // ---- The egg ---------------------------------------------------------------------------------------------------------------
    const W = 3.7,
      H = 5.1,
      EY = F + 1.1 + H,
      wide = (y) => W * Math.sqrt(Math.max(0, 1 - (y / H) ** 2)) * (1 - 0.2 * (y / H)),
      // Where it breaks: a line with teeth all around.
      edge = (x, z) => -1.5 + (Math.floor((Math.atan2(x, z) / TAU) * 16 + 16) & 1 ? 1 : 0)
    // Its spots have the colors of the feathers that it will have: where around it, how high, and how big.
    const SPOTS = [
      [0.42, 0.2, 1.4, VIOLET], [-0.62, -1.1, 1.15, MINT], [-0.3, 2.3, 1.05, ORANGE], [1.45, 2, 1.1, MINT], [1.3, -1.7, 1.05, ORANGE], [-1.5, 1, 1.25, VIOLET], [-1.75, -2.5, 0.95, '#ff9fc0'],
      [0.3, -3.3, 0.95, '#ff9fc0'], [0.75, 3.6, 0.7, LIME], [2.6, 0.5, 1.3, ORANGE], [-2.6, -1, 1.2, MINT], [3.1, 2.8, 0.9, VIOLET],
    ]
    const shell = (o, part, more) => o.at({ x: NX, y: EY, z: NZ, ...more }, () =>
      o.solid([-W - 0.3, -H, -W - 0.3], [W + 0.3, H, W + 0.3], t.cell * 0.7, (x, y, z) => Math.hypot(x, z) <= wide(y) && part(x, y, z), (x, y, z) => {
        const a = Math.atan2(x, z),
          far = wide(y)
        for (const [b, h, size, hex] of SPOTS) if (Math.hypot(Math.sin((a - b) / 2) * 2 * far, y - h) < size && Math.cos(a - b) > 0) return hex
        return y > 1.4 ? '#fffaf0' : y > -2 ? '#fff1dc' : '#fbe2c6'
      }, 'plain', { shine: 0.9, glow: 0.1 }))
    const whole = (x, y, z) => y < edge(x, z) && (Math.hypot(x, z) > wide(y) - 1 || y < 0.9 - H)
    // It moves now and then, and that is all it does.
    shell(m, whole, { group: 68 })
    t.was((o) => {
      shell(o, (x, y, z) => y >= edge(x, z), { group: 68 })
      // The first crack. It has been there for weeks, and somebody looks out of it.
      const on = (x, y, out = 0) => { const b = Math.asin(clamp(x / wide(y), -1, 1)); return [NX + Math.sin(b) * (wide(y) + out), EY + y, NZ + Math.cos(b) * (wide(y) + out), b] }
      const teeth = [[-1.5, 1.2], [-0.95, 1.75], [-0.5, 1.15], [0.05, 1.8]]
      for (const [k, line] of [teeth, teeth.map(([x, y]) => [-0.1 - x, y])].entries())
        for (let n = 1; n < line.length - k; n++) {
          const [[ax, ay], [bx, by]] = [line[n - 1], line[n]],
            [x, y, z, b] = on((ax + bx) / 2, (ay + by) / 2)
          o.box(x, y, z, Math.hypot(bx - ax, by - ay) + 0.12, 0.16, 0.7, '#5b4038', 'flat', { turn: Fl.math.spin(turn(Y, b), turn(Z, Math.atan2(by - ay, bx - ax))), group: 68 })
        }
      const [hx, hy, hz] = on(-0.06, 1.1, 0.12)
      o.box(hx, hy - 0.62, hz, 1.9, 1.16, 0.5, '#241a2e', 'flat', { group: 68 })
      for (const s of [-1, 1]) o.box(hx - 0.42, hy - 0.04 + s * 0.15 - 0.09, hz + 0.27, 0.5, 0.17, 0.08, MINT, 'flat', { glow: 0.8, turn: turn(Z, -s * 0.7), group: 68 })
      o.box(hx + 0.4, hy - 0.34, hz + 0.27, 0.56, 0.17, 0.08, MINT, 'flat', { glow: 0.8, group: 69 })
    })
    t.alarm(NX - 1.5, EY + 1, NZ + 6.4, '#ffe3c4', 7.5, 0.55)
    // Light comes out of it, and its roof lies beside the nest.
    t.grows(() => {
      m.disc(NX, EY - 2.3, NZ, 2.7, 0.4, '#fff0b0', 'flat', { cell: 0.6, glow: 0.9 })
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4
        m.box(NX + Math.sin(a) * (0.5 + (i % 3) * 0.7), EY - 1.5 + (i % 4) * 0.7, NZ + Math.cos(a) * (0.5 + (i % 3) * 0.7), 0.3, 0.3, 0.3, [LIME, MINT, '#ffffff'][i % 3], 'flat', { glow: 0.9, turn: turn(Y, i) })
      }
      m.at({ x: 5.7, y: top(5.7, -5.2) - 0.4, z: -5.2, angle: 0.6 }, () =>
        m.solid([-2.9, 0, -2.9], [2.9, 3, 2.9], t.cell * 0.72, (x, y, z) => { const d = Math.hypot(x, y * 1.05, z); return d <= 2.8 && d > 1.9 && !(z > 0.6 && Math.abs(x) < 0.9 && y < 1.7) }, (x, y, z) => (Math.hypot(x + 1.5, y - 1.7) < 0.9 && z > 0 ? VIOLET : Math.hypot(x - 1.9, y - 1) < 0.7 && z > 0 ? MINT : '#fff1dc'), 'plain', { shine: 0.8 }))
    }, 6)
    lamp(NX, EY + 0.6, NZ + 4.4, '#ffe9a8', 9, 1)

    // ---- How old it is ----------------------------------------------------------------------------------------------------------
    const DX = -0.85,
      DZ = 6.8,
      dy = top(DX, DZ)
    /** A calendar on the ground, where everybody sees it. */
    const day = (o, number, { head, paper, glow }) => o.at({ x: DX, y: dy, z: DZ, angle: 0.06 }, () => {
      o.box(0, -0.4, -0.2, 3.9, 3.9, 0.4, '#8c5a6a', 'planks')
      o.box(0, 0.1, 0.12, 3.5, 2.6, 0.3, paper, 'flat', { glow })
      o.box(0, 2.56, 0.16, 3.6, 0.9, 0.4, head, 'plain', { glow: 0.12 })
      for (const s of [-1, 1]) o.box(s * 1, 3.2, 0.2, 0.24, 0.66, 0.5, DARK)
      Fl.letters.write(o, 'DAY', { y: 2.72, z: 0.4, size: 0.085, deep: 0.1, color: '#ffffff', glow: 0.5 })
      Fl.letters.write(o, number, { y: 0.6, z: 0.3, size: 0.2, deep: 0.1, color: DARK })
    })
    t.was((o) => {
      day(o, '100', { head: '#f2685a', paper: '#fffaf0', glow: 0.16 })
      // All the days before, and nothing was different on any of them.
      for (let i = 0; i < 9; i++) {
        const x = DX - 1.6 + r() * 3.6,
          z = DZ + 0.9 + r() * 1.3
        o.box(x, top(x, z) + 0.02 + i * 0.03, z, 0.9, 0.08, 0.76, i % 3 ? '#fffaf0' : '#ffd9c0', 'flat', { turn: turn(Y, r() * 3) })
      }
    })
    t.grows(() => day(m, '101', { head: '#4fbf72', paper: LIME, glow: 0.3 }), 4)
    lamp(DX, dy + 3, DZ + 2.4, '#ffe9b8', 4.5, 0.5)

    // ---- What comes in: sessions and documents ------------------------------------------------------------------------------------
    const IX = -7,
      IZ = 1.3,
      iy = top(IX, IZ)
    m.disc(IX, iy - 0.5, IZ, 2, 0.8, '#d3b8b4', 'stone', { cell: 0.5 })
    /** A page with some lines on it. */
    const page = (o, x, y, z, w, hex = '#fffaf0', more = {}) => {
      o.box(x, y, z, w, w * 1.25, 0.14, hex, 'flat', { glow: 0.12, ...more })
      for (let i = 0; i < 3; i++) o.box(x - w * (i === 2 ? 0.16 : 0.04), y + w * (0.92 - i * 0.3), z + 0.09, w * (i === 2 ? 0.44 : 0.7), w * 0.12, 0.06, i ? '#b39fc4' : VIOLET, 'flat', more)
    }
    t.grows(() => {
      for (const [i, w] of [0.7, 0.7, 1.1, 1.6, 2].entries()) m.disc(IX, iy + 0.3 + i * 0.62, IZ, w, 0.63, i & 1 ? '#fff1e6' : VIOLET, 'plain', { cell: 0.36 })
      m.disc(IX, iy + 3.3, IZ, 1.5, 0.2, '#2a2136', 'flat', { cell: 0.36 })
      // From here everything goes to the test.
      for (const [a, b] of [[-5.5, 2.9], [-5, 3.7], [-4.5, 4.4]]) m.box(a, top(a, b) + 0.06, b, 0.4, 0.14, 0.4, LIME, 'flat', { glow: 0.7, turn: turn(Y, 0.6) })
    }, 5)
    t.was((o) => {
      // Piles that somebody has read, and nobody knows what was in them.
      for (const [x, z, n] of [[IX, IZ, 11], [-5.6, 2.7, 6], [-7.4, 3.4, 4], [-4.3, 1.6, 3]])
        for (let i = 0; i < n; i++) o.box(x + Math.sin(i * 2.1) * 0.16, (x === IX ? iy + 0.3 : top(x, z)) + i * 0.3, z + Math.cos(i * 1.7) * 0.14, 1.5, 0.28, 1.15, i % 3 ? '#fffaf0' : i % 2 ? '#c9c3ff' : '#ffd9c0', 'plain', { turn: turn(Y, Math.sin(i * 3.1) * 0.24) })
    })
    for (const k of [0, 1, 2]) t.grows(() => m.at({ group: 65 + k }, () => page(m, 0, -0.5, 0, 0.9, ['#fffaf0', '#dff8ea', '#ffe6cf'][k])), 2)
    lamp(IX + 1, iy + 3, IZ + 2.4, '#d8d0ff', 5, 0.6)

    // ---- Does it help? -------------------------------------------------------------------------------------------------------------
    const GX = -5.35,
      GZ = 5.2,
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
    t.grows(() => m.at({ x: GX, y: gy, z: GZ, angle: 0.2, s: 1.14 }, () => {
      for (const s of [-1, 1]) m.box(s * 1.5, 0.3, 0, 0.24, 4.2, 0.24, '#8c5a6a', 'planks')
      m.box(0, 1, 0, 3.3, 3.5, 0.3, DARK)
      m.box(-1.05, 1.3, 0.2, 0.6, 1, 0.14, '#9a8fae', 'flat', { glow: 0.1 })
      m.box(-0.3, 1.3, 0.2, 0.6, 2.5, 0.14, C.lime, 'flat', { glow: 0.24 })
      m.box(-0.66, 1.14, 0.2, 1.8, 0.12, 0.14, '#fff1e6', 'flat', { glow: 0.2 })
      for (const [j, row] of ['.###.', '##.##', '##.##', '#####', '##.##', '##.##'].entries()) for (let i = 0; i < 5; i++) if (row[i] === '#') m.box(0.5 + i * 0.22, 1.5 + (5 - j) * 0.3, 0.22, 0.222, 0.302, 0.14, C.lime, 'flat', { glow: 0.24 })
      m.box(0, 4.5, 0, 3.7, 0.3, 0.6, '#ef8293')
    }), 5)
    lamp(GX + 0.4, gy + 2.6, GZ + 2, '#e6ffc0', 4.5, 0.6)


    // ---- One for everything, and then somebody for each work ------------------------------------------------------------------------
    /** The hats of a writer, a builder and a tester, with the foot at 0. */
    const hats = [
      (o) => {
        o.box(0, 0, 0, 1.7, 0.3, 1.7, '#7d75d8')
        o.box(-0.14, 0.3, 0, 1.9, 0.46, 1.8, VIOLET)
        o.box(-0.3, 0.76, 0, 0.3, 0.3, 0.3, '#7d75d8')
      },
      (o) => {
        o.box(0, 0, 0.2, 2, 0.2, 2.2, '#ffb02e')
        o.box(0, 0.2, 0, 1.6, 0.8, 1.6, '#ffc84a', 'plain', { shine: 0.9 })
        o.box(0, 0.9, 0, 0.44, 0.3, 1.7, '#ffe08a', 'plain', { shine: 0.9 })
      },
      (o) => {
        o.box(0, 0, 0, 1.5, 0.3, 1.5, '#3f9f8c')
        o.box(0, 0.3, 0, 1.3, 0.7, 1.3, '#e9fff6')
        for (const s of [-1, 1]) o.box(s * 0.36, 0.36, 0.7, 0.54, 0.44, 0.16, MINT, 'flat', { glow: 0.5 })
      },
    ]
    const BX = 3.5,
      BZ = 5.6
    t.was((o) => o.at({ x: BX, y: top(BX, BZ) + 1.62, z: BZ, group: 64 }, () => [0, 1.1, 2.3].forEach((y, k) => o.at({ y, x: (k - 1) * 0.12 }, () => hats[k](o)))))
    const places = [[2.7, 6.9, 0.05, VIOLET], [5.7, 5, -0.5, '#ffc84a'], [7.8, 1.7, -0.9, MINT]]
    places.forEach(([x, z, angle, hex], k) => t.grows(() => m.at({ x, y: top(x, z), z, angle }, () => {
      m.disc(0, -0.5, 0, 1.6, 0.66, '#fff1e6', 'stone', { cell: 0.4 })
      m.disc(0, 0.16, 0, 1.3, 0.1, hex, 'flat', { cell: 0.4, glow: 0.24 })
      // The hat is the sign of the place.
      m.box(-1, 0.1, -0.7, 0.18, 3.3, 0.18, '#8c5a6a', 'planks')
      m.at({ x: -1, y: 3.4, z: -0.7, s: 0.86 }, () => hats[k](m))
      if (k === 0) {
        m.box(0.4, 0.2, -0.3, 1.6, 0.9, 0.9, '#8c5a6a', 'planks')
        page(m, 0.3, 1.1, -0.3, 1.1)
        m.box(0.96, 1.5, 0, 0.18, 1.2, 0.18, ORANGE, 'plain', { turn: turn(Z, -0.5) })
      } else if (k === 1) for (let i = 0; i < 11; i++) m.box(-0.5 + (i % 3) * 0.72 + (Math.floor(i / 3) & 1) * 0.2, 0.24 + Math.floor(i / 3) * 0.44, -0.4, 0.68, 0.42, 0.6, ['#ff8f6b', '#ff7a5c', '#ffa98a'][i % 3])
      else {
        m.box(0.3, 0.2, -0.3, 0.2, 1.2, 0.2, '#4b5675')
        dial(m, 0.3, 2.1, -0.3, 0.9, 0.24, '#4b5675', 'plain', { cell: 0.24 })
        dial(m, 0.3, 2.1, -0.2, 0.64, 0.24, '#bff5e4', 'flat', { cell: 0.24, glow: 0.4 })
      }
    }), 5))
    for (const [x, z] of places) lamp(x, top(x, z) + 2.6, z + 1.2, '#ffe6c8', 3.6, 0.5)

    // ---- What came out of the egg --------------------------------------------------------------------------------------------------
    const bird = Fl.bit.make({ at: [NX, F + 9, NZ], high: 4, tone: 'mint', wings: true, glow: 0.12 })
    bird.draw(m)
    let out = 0

    // ---- All around -------------------------------------------------------------------------------------------------------------------
    const candy = ['#fff6f2', '#ffd9e6', '#ffb9d2']
    for (const [x, z, s] of [[-8.3, -2.4, 1], [-6.9, -6, 1.3], [2.2, -8.6, 1.1], [8.7, -2.2, 0.8], [-8.4, 4.4, 0.6]]) tree(m, x, top(x, z) - 0.1, z, { size: s, leaves: candy, wood: '#8c5a6a' })
    post(t, 2.2, 3.2, {})
    post(t, -3.5, 2.4, {})
    t.scatter(28, (pen, i) => (i % 4 ? tree(pen, 0, 0, 0, { size: 0.65 + r() * 0.6, leaves: candy, wood: '#8c5a6a' }) : pen.box(0, 0, 0, 1 + r(), 0.9 + r() * 1.2, 1, r.pick(['#fff0df', '#e98792', '#cf6a86']), 'rock', { turn: turn(Y, r() * 3) })))

    t.crew.push(
      { at: [-3.5, top(-3.5, 7.5), 7.5], sign: 0, act: 'read', look: 1, then: { act: 'cheer' } },
      { at: [-7.7, top(-7.7, 4.9), 4.9], sign: 1, act: 'argue', look: 1, then: { act: 'cheer' } },
      { at: [-5.9, top(-5.9, 7), 7], sign: 2, act: 'argue', look: -1, then: { act: 'read', look: 1 } },
      { at: [BX, top(BX, BZ), BZ], sign: 0, act: 'stand', then: { at: [3.4, top(3.4, 7.3), 7.3], act: 'read', look: -1 } },
      { at: [5.9, top(5.9, 4.9), 4.9], sign: 1, act: 'ask', look: -1, then: { at: [6.7, top(6.7, 5.2), 5.2], act: 'hammer', look: -1 } },
      { at: [-5.4, top(-5.4, 0.4), 0.4], sign: 2, act: 'carry', path: [[-5.4, 0.4], [-4.2, 3]], load: '#fffaf0', then: { act: 'carry' } },
      { at: [1.4, top(1.4, 4), 4], sign: 1, act: 'ask', look: -1, then: { act: 'cheer' } },
      { at: [7.4, top(7.4, 1.1), 1.1], sign: 2, act: 'sleep', then: { at: [8.4, top(8.4, 2.9), 2.9], act: 'wave' } },
    )
    t.spots.egg = [NX, EY - 0.5, NZ + 2]
    t.spots.test = [GX, gy + 3, GZ]
    t.spots.hats = [5.6, top(5.6, 5) + 3, 5]
    void C
    return {
      moves: (s, on) => [
        [64, { turn: turn(Z, Math.sin(s * 1.7) * 0.09), pivot: [BX, top(BX, BZ) + 1.6, BZ] }],
        ...[68, 69].map((g) => [g, { turn: turn(Z, on > 0.1 ? 0 : Math.sin(s * 11) * Math.exp(-((s + 4) % 6) * 1.5) * 0.08), size: g === 69 && (s * 0.85) % 1 > 0.62 ? 0 : 1, pivot: [NX, EY - H, NZ] }]),
        ...[0, 1, 2].map((k) => {
          // Pages come from all sides and fall into the funnel.
          const u = (s * 0.17 + k / 3) % 1,
            a = k * 2.1 + 0.9,
            far = (1 - smooth(0, 0.72, u)) * 7
          return [65 + k, { move: [IX + Math.sin(a) * far, iy + 3.2 + Math.sin(clamp(u / 0.72) * Math.PI * 0.5 + Math.PI * 0.5) * 4.4 - smooth(0.72, 1, u) * 1.4, IZ + Math.cos(a) * far], turn: turn(Y, s * 1.2 + k), size: (on > 0.985 ? 1 : 0) * clamp(Math.min(u * 7, (1 - u) * 5)) }]
        }),
      ],
      /** It climbs out of the shell, and then it flies around the nest. */
      figure(R, { t: s, dt, on, yaw, calm }) {
        out = calm ? Number(on > 0.6) : clamp(out + (on > 0.6 ? dt / 2.6 : -dt * 3))
        const rises = smooth(0.1, 0.5, out),
          goes = smooth(0.45, 1, out),
          a = s * 0.55 + 0.6,
          way = [(2.5 + Math.sin(a) * 3.1) * goes, mix(-7.6, mix(-3.4, -2.8 + Math.sin(a * 2) * 0.6, goes), rises), Math.cos(a) * 5.6 * goes]
        bird.pose(R, { t: s, yaw, move: way, size: smooth(0, 0.2, out), roll: -Math.cos(a) * 0.22 * goes, arms: 0.3 * (1 - goes), spread: smooth(0.3, 0.7, out), flap: Math.sin(s * 8.5) * 0.9 })
      },
    }
  },
})
