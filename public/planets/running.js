/**
 * "How many are working in here?" Somebody hammers in the clouds, and two build one house at the same place. When one
 * can see who is there, it is a city, and every house has a light.
 */
Fl.plans.push({
  id: 'running',
  face: 0.14,
  seed: 53,
  air: '#8cc8ff',
  heart: [0, 14, 1.6],
  // Where Fledgent comes down, and with what.
  help: { x: -5.5, z: 8.1, tool: 'screen' },
  paint(t) {
    const soft = Fl.planet.hills(53)
    return (x, y, z, up) => {
      const n = soft(x * 0.15, y * 0.15, z * 0.15) * 0.7 + soft(x * 0.42, y * 0.42, z * 0.42) * 0.3
      if (up && y > 9.4) return '#7e8db4'
      if (up && y > 7.4) return n > 0.5 ? '#6f9bd6' : '#5b86c9'
      // The biggest one has bands of clouds, and a storm.
      const storm = z > 0 ? Math.hypot((x - 3.4) / 3.3, (y + 2.6 + n) / 1.7) : 9
      if (storm < 1) return storm < 0.55 ? '#ffb08a' : '#ffd2b0'
      const band = Math.sin(y * 0.98 + n * 3.4 + x * 0.05) + (n - 0.5) * 0.9
      return band > 0.62 ? '#e6effb' : band > 0.16 ? '#9cc3ef' : band > -0.3 ? '#5f92da' : band > -0.72 ? '#3f6fc2' : '#31569f'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, TAU, random } = Fl.math,
      { C, X, Y, Z, text, tree, post, ring } = Fl.shapes
    const F = 12,
      // Its moons: group, how crooked the way is and to which side, how fast, and where it starts.
      moons = [[77, 0.1, X, 0.34, 0.4], [78, 0.16, Z, 0.22, 2.7], [79, -0.12, X, 0.15, 4.6]]

    // ---- Streets ------------------------------------------------------------------------------------------------------------
    m.disc(0, F - 0.3, -0.6, 7.6, 0.45, '#8e9cc2', 'stone', { cell: 0.8 })
    t.grows(() => {
      for (const x of [-3.5, 3.5]) m.box(x, F + 0.14, -0.8, 1.1, 0.08, 11.6, '#4d5878', 'flat')
      for (const z of [-4, 0.9]) m.box(0, F + 0.15, z, 13.4, 0.08, 1.1, '#4d5878', 'flat')
      for (let i = -5; i <= 5; i++) for (const z of [-4, 0.9]) m.box(i * 1.2, F + 0.2, z, 0.5, 0.06, 0.12, '#ffe7a8', 'flat', { glow: 0.3 })
    }, 4)

    // ---- Houses ---------------------------------------------------------------------------------------------------------------
    const plots = [
      // Where it belongs, how wide and high, its color, and where somebody has put it.
      [-5.5, -1.5, 2.3, 5.4, '#ff8f6b', [1.4, 1.1, 1.3]],
      [-1.5, -1.6, 2.1, 7.2, '#8fa8f0', [-2.6, -0.2, 2.2]],
      [1.5, -1.6, 2.1, 5.8, '#ffd06a', [2.6, 0.7, -1.6]],
      [5.5, -1.6, 2.3, 6.6, '#79d6c0', [-1.8, -0.9, 2.8]],
      [-5.2, 3.2, 2, 2.9, '#c9a2f2', [1.5, 0.6, -1.6]],
      [-1.5, 3.5, 2.1, 3.5, '#ff9fbf', [1.9, 0, 0.1]],
      [1.5, 3.5, 2.1, 3.1, '#8fe0ff', [-0.9, 0.5, 0.5]],
      [5.2, 3.1, 2, 3.3, '#ffb56b', [1.6, 0.9, 1.5]],
      [-5, -6, 1.9, 7.6, '#9fb4f5', [-1.6, -1, 1.5]],
      [5, -6, 1.9, 8.4, '#f2a2c8', [1.4, -1.2, 1.2]],
    ]
    plots.forEach(([x, z, w, h, hex, away], k) => {
      const y = top(x, z) < F ? top(x, z) : F + 0.1,
        q = random(k * 7 + 3)
      t.comes(() => {
        m.box(x, y - 0.5, z, w + 0.3, 0.7, w + 0.3, '#c4cde4', 'stone')
        m.box(x, y + 0.2, z, w, h, w, hex, 'plain')
        const dark = Fl.math.blend(hex, '#2b2f55', 0.34)
        for (let j = 0; j < Math.floor((h - 0.7) / 1.02); j++)
          for (let i = 0; i < 2; i++) {
            const a = (i - 0.5) * w * 0.48,
              on = q() < 0.62,
              more = on ? { night: 0.8 } : {}
            m.box(x + a, y + 0.9 + j * 1.02, z + w / 2 + 0.02, w * 0.27, 0.6, 0.1, on ? C.warm : dark, 'flat', more)
            m.box(x + w / 2 + 0.02, y + 0.9 + j * 1.02, z + a, 0.1, 0.6, w * 0.27, on ? C.warm : dark, 'flat', more)
            m.box(x - w / 2 - 0.02, y + 0.9 + j * 1.02, z + a, 0.1, 0.6, w * 0.27, on ? C.warm : dark, 'flat', more)
          }
        m.box(x, y + 0.2 + h, z, w + 0.34, 0.3, w + 0.34, dark)
        if (k % 3 === 0) m.box(x - w * 0.2, y + h + 0.5, z, 0.7, 0.9, 0.7, dark)
        if (k % 3 === 1) for (let i = 0; i < 3; i++) m.box(x, y + h + 0.5 + i * 0.4, z, w * (0.8 - i * 0.24), 0.42, w * (0.8 - i * 0.24), i & 1 ? hex : dark)
      }, (b) => [b.x + away[0], b.y + away[1] * 0.8, b.z + away[2]], { needs: 5 })
      // A light on every roof: green works, orange waits for you.
      const waits = k === 4,
        ly = y + h + (k % 3 === 1 ? 1.8 : 1)
      t.grows(() => {
        m.box(x + w * 0.3, y + h + 0.4, z + w * 0.3, 0.14, 1.2, 0.14, '#2b2f55')
        m.box(x + w * 0.3, y + h + 1.6, z + w * 0.3, 0.5, 0.5, 0.5, waits ? '#ff9c42' : '#9bffd0', 'flat', { glow: 0.85, group: waits ? 48 : 0 })
      }, 4)
      t.beams ??= []
      t.beams.push({ at: [x + w * 0.3, ly + 0.9, z + w * 0.3], waits })
      if (k === 4 || k === 7 || k === 1) lamp(x, y + 1.6, z + w / 2 + 1, '#ffc27a', 5, 0.34)
    })

    // ---- The tower from which one sees everybody -----------------------------------------------------------------------------
    const TZ = -5.6,
      HIGH = 11.4
    t.grows(() => {
      for (let i = 0; i < 12; i++) m.disc(0, F + 0.1 + i * 0.94, TZ, 0.95 - i * 0.03, 0.95, i & 1 ? '#f2f5fd' : '#dfe6f7', 'plain', { cell: 0.32 })
      m.disc(0, F + HIGH, TZ, 2.3, 0.4, '#c4cde4', 'plain', { cell: 0.4 })
      m.disc(0, F + HIGH + 0.4, TZ, 1.9, 1.3, '#a6ecff', 'flat', { cell: 0.38, glow: 0.3 })
      m.disc(0, F + HIGH + 1.7, TZ, 2.3, 0.4, '#f2f5fd', 'plain', { cell: 0.4 })
      m.box(0, F + HIGH + 2.1, TZ, 0.4, 0.9, 0.4, '#8e9cc2')
      m.at({ y: F + HIGH + 3, z: TZ, group: 49 }, () => {
        m.box(0, 0, 0, 3, 1.5, 0.24, '#ffffff')
        m.box(0, 0.2, 0.16, 2.5, 1.1, 0.1, '#79e2c1', 'flat', { glow: 0.3 })
        m.box(0, 0.6, 0.7, 0.16, 0.16, 1.1, '#8e9cc2')
        m.box(0, 0.5, 1.3, 0.4, 0.4, 0.3, '#ff5a4a', 'flat', { glow: 0.7 })
      })
    }, 8)
    lamp(0, F + HIGH + 1, TZ + 3, '#a6f2e4', 8, 0.5)

    // ---- Before: clouds. Nobody sees anything. --------------------------------------------------------------------------------
    t.was((o) => {
      const q = random(8),
        soft = Fl.planet.hills(5)
      for (const [x, y, z, s, up] of [[-5.6, 15.4, 3.6, 3.1, 1.7], [-1.9, 16.5, 4.6, 3, 1.6], [5.2, 15.9, 3.4, 3.2, 1.7], [1.2, 19, 0.4, 3.6, 1.9], [-4.6, 18.9, -1.4, 3.3, 1.9], [5.4, 19.3, -3, 3.2, 1.8], [-0.4, 21.6, -3.8, 3, 1.5], [-7.4, 15.2, -2.6, 2.4, 1.3], [7.9, 14.4, -0.6, 2.2, 1.3], [1.9, 14.3, 7, 2.3, 1.2]])
        o.blob(
          [[x, y, z, s, up], [x + s * 0.6, y - 0.3, z + 0.5, s * 0.66, up * 0.8], [x - s * 0.55, y + 0.25, z - 0.3, s * 0.7, up * 0.85]],
          (a, b) => (soft(a * 0.5, b * 0.9, z) + (b - y) * 0.16 > 0.52 ? '#aab2d8' : b < y - 0.5 ? '#5f668f' : '#848cb8'),
          'plain',
          { cell: 0.62, shine: 0.1, air: true },
        )
      // Noise.
      for (let i = 0; i < 9; i++) o.box(q.between(-7, 7), q.between(14, 20), q.between(2.5, 6.4), 0.34, 0.34, 0.34, q.pick(['#ffe27a', '#ffb65c']), 'flat', { glow: 0.7, turn: turn([1, 1, 0], i) })
      text(o, '!', 0.4, 18.4, 6.2, 0.42, '#ffe27a', { glow: 0.6, look: 'flat' })
    })
    t.alarm(0.4, 14.4, 6, '#ffb24a', 5, 1.1)

    // ---- Somebody waits for an answer ------------------------------------------------------------------------------------------
    const WX = -7.4,
      WZ = 1.2,
      wy = top(WX, WZ)
    m.box(WX, wy - 0.3, WZ, 1.6, 0.5, 1.6, '#c4cde4', 'stone')
    m.box(WX, wy + 0.2, WZ, 0.2, 3.9, 0.2, '#2b2f55')
    m.at({ x: WX, y: wy + 3.4, z: WZ, group: 50 }, () => {
      m.box(0, 0.5, 0, 1.3, 0.24, 1.3, '#ffc84a')
      m.box(0, -0.2, 0, 1, 0.72, 1, '#ffc84a')
      m.box(0, -0.5, 0, 0.3, 0.34, 0.3, '#8c5534')
    })
    m.box(WX, wy + 4.3, WZ, 0.5, 0.5, 0.5, '#ff9c42', 'flat', { glow: 0.8, group: 48 })
    t.alarm(WX + 0.4, wy + 4, WZ + 1.3, '#ff9c42', 4.5, 1)

    // ---- All around ----------------------------------------------------------------------------------------------------------
    for (const [x, z, s] of [[-8.3, -3.4, 0.9], [8.6, 1, 0.9], [-3.4, 7.2, 0.7], [3.4, 7.2, 0.72], [8.4, -4, 0.8]]) tree(m, x, top(x, z) - 0.1, z, { size: s, leaves: ['#58b6a6', '#7fd6bd', '#3f9a90'], wood: '#5d4a66' })
    for (const [x, z] of [[-3.5, 5.8], [3.5, 5.8], [0, 6.4]]) post(t, x, z, {})
    t.scatter(26, (pen, i) => {
      if (i % 4 === 0) return tree(pen, 0, 0, 0, { size: 0.6 + r() * 0.5, kind: 'pine', leaves: ['#58b6a6', '#7fd6bd', '#3f9a90'], wood: '#5d4a66' })
      // Small houses, on all sides.
      const w = 0.9 + r() * 0.5,
        h = 1 + r() * 1.6
      pen.box(0, 0, 0, w, h, w, r.pick(['#ff8f6b', '#8fa8f0', '#ffd06a', '#79d6c0', '#f2a2c8', '#dbe9fa']))
      pen.box(0, h, 0, w + 0.2, 0.2, w + 0.2, '#3f4a78')
      for (let k = 0; k < 3; k++) pen.box(((k % 2) - 0.5) * w * 0.45, 0.3 + (k >> 1) * 0.6, w / 2 + 0.02, 0.26, 0.34, 0.06, C.warm, 'flat', { night: 0.9 })
    })
    // Somebody works on each of its moons, too.
    for (const [g, far, size, tones, light_] of [[77, 17.6, 1.35, ['#c98f6b', '#e0b08a', '#f1cfa6'], '#9bffd0'], [78, 21.6, 1.9, ['#9fb4d8', '#c3d2ea', '#e6eefa'], '#ffb04c'], [79, 25.6, 1.6, ['#7d7aa8', '#9a95c4', '#bdb8de'], '#9bffd0']])
      t.moon(g, far, size, tones, {
        dents: 4,
        more(m) {
          m.box(0, size - 0.1, 0, 0.13, 1.1, 0.13, '#2b2f55')
          m.box(0, size + 1, 0, 0.44, 0.44, 0.44, light_, 'flat', { glow: 0.9 })
        },
      })
    void ring
    void PI
    void TAU

    t.crew.push(
      { at: [-0.9, F + 0.15, 6.1], sign: 0, act: 'hammer', look: 1, then: { at: [-3.5, F + 0.2, 4.6], act: 'hammer', look: 1 } },
      { at: [1.6, F + 0.15, 6], sign: 1, act: 'hammer', look: -1, then: { at: [3.5, F + 0.2, 4.7], act: 'hammer', look: -1 } },
      { at: [-6.5, top(-6.5, 2.4), 2.4], sign: 2, act: 'ask', look: -1, then: { act: 'wave' } },
      { at: [-3.4, F + 0.15, 0.8], sign: 0, act: 'walk', path: [[-3.4, 0.8], [3.4, 1]], then: { act: 'walk', path: [[-6.6, 0.9], [6.6, 0.9]] } },
      { at: [3.6, F + 0.15, 2.4], sign: 1, act: 'hammer', look: 1, then: { act: 'walk', path: [[3.5, 5], [3.5, -4]] } },
      { at: [-4, F + 0.15, 5.4], sign: 1, act: 'walk', path: [[-4, 5.4], [-2.6, 6.6]], then: { at: [0, F + 0.2, 1.1], act: 'wave' } },
      { at: [5.4, top(5.4, 5.6), 5.6], sign: 2, act: 'stand', look: -1, then: { act: 'cheer' } },
      { at: [7.3, top(7.3, 0.8), 0.8], sign: 0, act: 'hammer', look: -1, then: { act: 'cheer' } },
    )
    t.spots.many = [0.6, 19.4, 3.4]
    t.spots.same = [0.4, F + 5.4, 4.8]
    t.spots.wait = [WX, wy + 5, WZ]
    return {
      beams: t.beams,
      tower: [0, F + HIGH + 1.1, TZ],
      moves: (s, on) => [
        ...moons.map(([g, tilt, way, speed, from]) => [g, { turn: spin(turn(way, tilt), turn(Y, s * speed + from)) }]),
        [48, { glow: s % 1.1 < 0.6 ? 1.2 : 0.12 }],
        [49, { turn: turn(Y, s * 0.7), pivot: [0, 0, TZ] }],
        [50, { turn: turn(Z, on > 0.99 ? 0 : Math.sin(s * 6) * 0.34 * (Math.sin(s * 0.9) > 0 ? 1 : 0.1)), pivot: [WX, wy + 4, WZ] }],
      ],
    }
  },
})
