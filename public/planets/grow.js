/**
 * "Again?!" The same wall falls every day, and the same seedling is planted every day. When what you correct becomes a
 * rule of the project, the wall stands, and the tree grows.
 */
Fl.plans.push({
  id: 'grow',
  face: 0.24,
  seed: 61,
  air: '#b6f58c',
  heart: [1.6, 13, 1.4],
  // A pond.
  dig: (x, y, z) => y > 9.3 && ((x + 4.6) / 2.5) ** 2 + ((z - 4.7) / 1.9) ** 2 < 1,
  paint(t) {
    const soft = Fl.planet.hills(61)
    return (x, y, z, up) => {
      const n = soft(x * 0.16, y * 0.16, z * 0.16) * 0.7 + soft(x * 0.42, y * 0.42, z * 0.42) * 0.3
      if (up && y > 7.4) return n > 0.56 ? '#8fd45c' : n > 0.43 ? '#79c552' : '#67b44e'
      return n > 0.62 ? '#b98a5a' : n > 0.5 ? '#6cb850' : n > 0.4 ? '#4f9f4c' : n > 0.31 ? '#3d8550' : '#8a6246'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, TAU, cross, unit, sub, clamp } = Fl.math,
      { C, X, Y, Z, text, tree, post } = Fl.shapes
    const T = [0.4, 12, -2.6]

    // ---- The tree ----------------------------------------------------------------------------------------------------------
    /** A branch from one place to another. */
    const limb = (a, b, w, hex) => {
      const d = sub(b, a),
        long = Math.hypot(...d),
        side = cross([0, 1, 0], unit(d))
      m.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - long / 2, (a[2] + b[2]) / 2, w, long * 1.08, w, hex, 'planks', { turn: Math.hypot(...side) < 1e-3 ? undefined : turn(side, Math.acos(clamp(d[1] / long, -1, 1))) })
    }
    const bark = ['#8a5636', '#9c6540', '#7a4a30'],
      at = (x, y, z) => [T[0] + x, T[1] + y, T[2] + z]
    t.grows(() => {
      for (let i = 0; i < 7; i++) m.disc(T[0] + Math.sin(i * 0.5) * 0.2, T[1] + i * 0.86 - 0.3, T[2], 1.3 - i * 0.09, 0.9, bark[i % 3], 'planks', { cell: 0.4 })
      for (const a of [0.4, 1.7, 2.9, 4.1, 5.4]) limb(at(Math.cos(a) * 0.8, 0.9, Math.sin(a) * 0.8), at(Math.cos(a) * 2.2, -0.5, Math.sin(a) * 2.2), 0.6, bark[1])
      for (const [b, w] of [[[-3.4, 8.3, 0.8], 0.7], [[3.3, 8.7, 0.3], 0.7], [[0.4, 10.4, -0.4], 0.8], [[-1.4, 7.6, 2.4], 0.5], [[1.9, 7.4, 2.3], 0.5]]) limb(at(0, 4.9, 0), at(...b), w, bark[2])
    }, 9)
    const soft = Fl.planet.hills(4),
      greens = ['#4f9f4c', '#63b552', '#7ecb5c', '#9fdf72']
    t.grows(() => {
      for (const [x, y, z, s, up] of [[-3.9, 9, 0.6, 2.7, 2.1], [3.8, 9.4, 0.3, 2.7, 2.1], [0.1, 11.8, -0.6, 3.4, 2.5], [-1.6, 8.4, 2.6, 1.9, 1.5], [2.1, 8.3, 2.5, 1.9, 1.5], [-2.3, 11.1, -1.4, 2.4, 1.8], [2.6, 11.3, -1.5, 2.4, 1.8]])
        m.blob([[T[0] + x, T[1] + y, T[2] + z, s, up]], (a, b, c) => greens[clamp(Math.floor((soft(a * 0.6, b * 0.6, c * 0.6) * 0.8 + (b - T[1] - y) * 0.14 + 0.2) * 4), 0, 3)], 'leaves', { cell: 0.62, wind: 0.1 })
    }, 10)
    // What they have learned hangs in it and shines.
    const fruits = [[-5, 7.3, 2], [-3, 6.9, 3.4], [-0.3, 7.6, 3.6], [2.4, 6.6, 3.7], [4.7, 7.2, 2], [-4.6, 10.4, 2.2], [0.5, 10, 2.8], [4.2, 10.7, 1.6]]
    t.grows(() => fruits.forEach(([x, y, z], i) => {
      const hex = ['#ffd45c', '#8ff0d2', '#ff9fce', '#c9f55c'][i % 4]
      m.box(T[0] + x, T[1] + y + 0.84, T[2] + z, 0.14, 0.5, 0.14, '#7a4a30')
      m.box(T[0] + x, T[1] + y, T[2] + z, 0.86, 0.86, 0.86, hex, 'flat', { glow: 0.5 })
      m.box(T[0] + x, T[1] + y + 0.2, T[2] + z + 0.44, 0.44, 0.44, 0.06, '#ffffff', 'flat', { glow: 0.3 })
    }), 5)
    lamp(T[0] - 2.4, T[1] + 7.6, T[2] + 4, '#ffe08a', 7, 0.7)
    lamp(T[0] + 3, T[1] + 7.4, T[2] + 4, '#a8ffd8', 7, 0.6)
    // Before, there is only a stump and a very small beginning.
    t.was((o) => {
      o.disc(T[0], T[1] - 0.1, T[2], 1.1, 1, '#8a6246', 'planks', { cell: 0.36 })
      o.disc(T[0], T[1] + 0.9, T[2], 0.9, 0.1, '#d8b98a', 'flat', { cell: 0.36 })
      o.box(T[0] + 0.9, T[1], T[2] + 1.2, 0.12, 0.8, 0.12, '#7ecb5c')
    })

    // ---- The seedlings of the last days, each with a small stone ----------------------------------------------------------------
    t.was((o) => {
      for (let i = 0; i < 5; i++) {
        const x = -2.1 + i * 1.5,
          z = 5.6 + Math.sin(i * 1.3) * 0.35 - (i === 4 ? 0.5 : 0),
          y = top(x, z)
        o.box(x, y - 0.1, z, 0.8, 0.7, 0.8, '#c9744d')
        o.box(x, y + 0.6, z, 0.94, 0.18, 0.94, '#d98a63')
        const dead = i < 4
        o.box(x + (dead ? 0.12 : 0), y + 0.7, z, 0.12, 0.8, 0.12, dead ? '#a98b56' : '#7ecb5c', 'plain', { turn: dead ? turn(Z, -0.5) : undefined })
        o.box(x + (dead ? 0.5 : 0.2), y + (dead ? 1 : 1.4), z, 0.5, 0.16, 0.3, dead ? '#b99a5c' : '#9fdf72', 'leaves', { turn: turn(Z, dead ? -0.9 : 0.4) })
        if (dead) {
          o.box(x - 0.04, y - 0.1, z + 1, 0.7, 0.9, 0.2, '#b9bccb', 'stone')
          o.box(x - 0.04, y + 0.8, z + 1, 0.44, 0.18, 0.2, '#b9bccb', 'stone')
        }
      }
    })
    // Afterwards there are flowers.
    t.grows(() => {
      for (let i = 0; i < 30; i++) {
        const a = -0.4 + (i / 30) * 3.9,
          d = 4.9 + (i % 3) * 0.8,
          x = T[0] + Math.cos(a) * d,
          z = T[2] + 2.6 + Math.sin(a) * d * 0.8
        if (((x + 4.6) / 2.9) ** 2 + ((z - 4.7) / 2.3) ** 2 < 1 || Math.hypot(x, z) > 9.4) continue
        const y = top(x, z)
        m.box(x, y, z, 0.1, 0.5, 0.1, '#4f9f4c')
        m.box(x, y + 0.46, z, 0.36, 0.26, 0.36, ['#ff8fbd', '#ffd45c', '#ffffff', '#c6a7ff'][i % 4], 'plain', { glow: 0.06, wind: 0.1 })
      }
    }, 3)

    // ---- The wall -------------------------------------------------------------------------------------------------------------
    const WX = 6.6,
      WZ = 3.2,
      wy = Math.min(top(WX, WZ), top(WX - 1, WZ + 1)),
      bricks = ['#ffb56b', '#f59a5a', '#ffc98a']
    const wall = (from, to) => m.at({ x: WX, y: wy, z: WZ, angle: -0.56 }, () => {
      for (let j = from; j < to; j++) for (let i = 0; i < 5; i++) m.box(-2 + i * 1 + (j & 1) * 0.26 - 0.13, j * 0.62 - 0.2, 0, 0.98, 0.61, 0.9, bricks[(i * 2 + j) % 3])
    })
    wall(0, 1)
    t.comes(() => wall(1, 7), (b, i) => [WX - 2.6 + (i % 6) * 0.9 + r() * 0.5, top(WX - 1, WZ + 2.4) + 0.3 + Math.floor(i / 14) * 0.5, WZ + 1.1 + r() * 2], { how: 'ground', needs: 5 })
    t.grows(() => m.at({ x: WX, y: wy, z: WZ, angle: -0.56 }, () => {
      m.box(0, 4.1, 0, 5.4, 0.3, 1.2, '#fff1cf')
      for (let k = 0; k < 3; k++) for (const [a, b] of [[-0.3, 0.1], [-0.15, -0.06], [0, 0.1], [0.15, 0.26], [0.3, 0.42]]) m.box(-1.6 + k * 1.6 + a, 2.2 + b, 0.5, 0.19, 0.19, 0.12, C.lime, 'flat', { glow: 0.6 })
    }), 4)

    // ---- Does this skill help? Two beds, one with it and one without ---------------------------------------------------------------
    const GX = -6.9,
      GZ = -0.8,
      gy = top(GX, GZ)
    m.at({ x: GX, y: gy, z: GZ, angle: 0.42 }, () => {
      m.box(0, -0.4, 0, 4.3, 0.7, 3, '#d9cfc6', 'stone')
      for (const s of [-1, 1]) m.box(s * 1, 0.3, 0.1, 1.5, 0.3, 2.2, '#6b4530')
    })
    t.was((o) => o.at({ x: GX, y: gy, z: GZ, angle: 0.42 }, () => {
      // A box with many stars on it. That is all one knows.
      o.box(0, 0.4, 0.3, 1.9, 1.3, 1.4, '#ffc84a', 'plain', { shine: 1 })
      o.box(0, 1.7, 0.3, 2.1, 0.3, 1.6, '#ffe08a', 'plain', { shine: 1 })
      for (let i = -1; i <= 1; i++) {
        o.box(i * 0.56, 0.9, 1.02, 0.4, 0.14, 0.08, '#ffffff', 'flat', { glow: 0.5 })
        o.box(i * 0.56, 0.77, 1.02, 0.14, 0.4, 0.08, '#ffffff', 'flat', { glow: 0.5 })
      }
      text(o, '?', 0, 2.5, 0.4, 0.26, '#ffe27a', { glow: 0.5, look: 'flat' })
    }))
    t.grows(() => m.at({ x: GX, y: gy, z: GZ, angle: 0.42 }, () => {
      for (let i = 0; i < 4; i++) {
        const z = -0.7 + i * 0.5
        m.box(-1, 0.6, z, 0.1, 0.5, 0.1, '#8fae5c')
        m.box(-1, 1, z, 0.3, 0.16, 0.24, '#a5b96a', 'leaves')
        m.box(1, 0.6, z, 0.14, 1.5, 0.14, '#4f9f4c')
        m.box(1, 1.3, z, 0.8, 0.34, 0.4, '#7ecb5c', 'leaves', { wind: 0.1 })
        m.box(1, 2, z, 0.46, 0.46, 0.46, i & 1 ? '#ffd45c' : '#ff8fbd', 'flat', { glow: 0.3 })
      }
      for (const s of [-1, 1]) for (const z of [-1.2, 1.3]) m.box(s * 1.95, 0.3, z, 0.16, 3.2, 0.16, '#f6fbff')
      for (const z of [-1.2, 1.3]) m.box(0, 3.5, z, 4.1, 0.16, 0.16, '#f6fbff')
      for (const s of [-1, 1]) m.box(s * 1.95, 3.5, 0.05, 0.16, 0.16, 2.6, '#f6fbff')
      for (const s of [-1, 1]) m.box(s * 1, 3.96, 0.05, 2.2, 0.12, 2.8, '#c4f2ff', 'flat', { turn: turn(Z, -s * 0.42), glow: 0.14 })
    }), 5)
    lamp(GX + 1.4, gy + 2.4, GZ + 1.6, '#c4ffe0', 4.5, 0.6)

    // ---- Your voice ---------------------------------------------------------------------------------------------------------------
    const VX = -1.6,
      VZ = 2.5,
      vy = top(VX, VZ)
    m.box(VX, vy - 0.2, VZ, 1.1, 0.4, 1.1, '#d9cfc6', 'stone')
    m.box(VX, vy, VZ, 0.22, 3.3, 0.22, '#2b2740')
    m.at({ x: VX, y: vy + 3.4, z: VZ, group: 56 }, () => {
      for (let i = 0; i < 6; i++) {
        const s = 0.5 + i * 0.27
        m.box(0, -s / 2, 0.2 + i * 0.33, s, s, 0.34, i === 5 ? '#c9f55c' : i & 1 ? '#79e2c1' : '#63cfae')
      }
      m.box(0, -0.66, 2.05, 1.32, 1.32, 0.06, '#12303a', 'flat')
      m.box(0, -0.2, 2.1, 0.4, 0.4, 0.2, '#ffd45c', 'flat', { glow: 0.3 })
      m.box(0, -0.42, -0.24, 0.6, 0.84, 0.6, '#2f9f97')
      m.box(0, -1, -0.1, 0.2, 0.7, 0.3, '#2b2740')
    })

    // ---- All around ---------------------------------------------------------------------------------------------------------------
    for (let z = 3.1; z < 6.4; z += 0.5) {
      const w = Math.sqrt(Math.max(0, 1 - ((z + 0.25 - 4.7) / 1.9) ** 2)) * 5
      if (w > 0.6) m.box(-4.6, 9.3, z + 0.25, w + 0.5, 1.1, 0.52, '#3fc0d6', 'water', { shine: 0.4 })
    }
    for (const [x, z, s, k] of [[8.6, -1.4, 1.1, 'round'], [7.4, -5, 1.3, 'round'], [-7, -6, 1.3, 'round'], [-4, -8, 1.1, 'pine'], [4.2, -8, 1.2, 'pine'], [-8.6, 2.4, 0.8, 'round'], [2.8, 8.2, 0.7, 'round'], [-1.6, 8.5, 0.6, 'round']]) tree(m, x, top(x, z) - 0.1, z, { size: s, kind: k })
    post(t, -2.7, 7.3, {})
    post(t, 4.6, 6.9, {})
    t.scatter(34, (pen, i) => (i % 5 ? tree(pen, 0, 0, 0, { size: 0.6 + r() * 0.7, kind: i & 1 ? 'pine' : 'round' }) : pen.box(0, 0, 0, 1 + r(), 0.8 + r(), 1, '#b9bccb', 'rock', { turn: turn(Y, r() * 3) })))
    // Our own planet has a moon, too.
    t.moon(76, 22, 2.7, ['#8f93a8', '#a9adbf', '#c3c6d4', '#dcdde6'], { dents: 7 })
    void X
    void PI
    void TAU

    t.crew.push(
      { at: [4.2, top(4.2, 4.6), 4.6], sign: 0, act: 'hammer', look: 1, then: { at: [4.4, top(4.4, 5), 5], act: 'cheer' } },
      { at: [5.4, top(5.4, 6.2), 6.2], sign: 1, act: 'argue', look: 1, then: { act: 'wave' } },
      { at: [0.2, top(0.2, 7), 7], sign: 2, act: 'walk', path: [[-2, 6.9], [3.4, 6.6]], then: { act: 'carry', path: [[-2, 6.9], [3.4, 6.6]], load: '#ffd45c' } },
      { at: [1.8, top(1.8, 2.6), 2.6], sign: 0, act: 'stand', look: -1, then: { act: 'cheer' } },
      { at: [0.1, top(0.1, 2), 2], sign: 1, act: 'argue', look: -1, then: { act: 'read', look: 1 } },
      { at: [-4.7, top(-4.7, 1), 1], sign: 2, act: 'ask', look: -1, then: { act: 'wave' } },
      { at: [-7.6, top(-7.6, 1.9), 1.9], sign: 0, act: 'stand', look: 1, then: { act: 'cheer' } },
    )
    t.spots.wall = [WX - 0.6, wy + 4.6, WZ + 1]
    t.spots.skill = [GX + 0.4, gy + 4.6, GZ + 0.6]
    t.spots.voice = [VX, vy + 4.6, VZ]
    return { voice: [VX, vy + 4.4, VZ + 0.6], moves: (s) => [[76, { turn: spin(turn(Z, 0.2), turn(Y, s * 0.16 + 1)) }], [56, { turn: turn(Y, Math.sin(s * 0.8) * 0.24 + 1.02), size: 1 + Math.max(0, Math.sin(s * 9)) * 0.03, pivot: [VX, vy + 3.4, VZ] }]] }
  },
})
