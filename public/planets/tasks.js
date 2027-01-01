/**
 * "Where are the tasks?" They fly around the planet, and nobody knows which one is next. When they belong to the
 * project, they hang on one board, and the ring of cards is a tidy ring.
 */
Fl.plans.push({
  id: 'tasks',
  face: 0.02,
  seed: 37,
  air: '#ffdf8f',
  heart: [0, 14, 1],
  // Where Fledgent comes down, and with what.
  help: { x: 7.2, z: 6.2, tool: 'check' },
  paint(t) {
    const soft = Fl.planet.hills(37)
    return (x, y, z, up) => {
      const n = soft(x * 0.15, y * 0.15, z * 0.15) * 0.7 + soft(x * 0.4, y * 0.4, z * 0.4) * 0.3
      if (up && y > 7.4) return n > 0.56 ? '#f6dc96' : n > 0.44 ? '#f0cd78' : '#e6bb60'
      // Waves of sand.
      const wave = Math.sin(y * 0.9 + n * 7 + x * 0.1)
      return n > 0.63 ? '#4fb3a2' : wave > 0.45 ? '#f2d184' : wave > -0.35 ? '#e2b25a' : '#cf9546'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, TAU, mix } = Fl.math,
      { C, X, Y, Z, text, tree, post, bricks } = Fl.shapes
    const TODO = '#5bb7ff',
      DOING = '#ff9c42',
      DONE = '#c9f55c',
      paper = ['#fffaf0', '#fff2b8', '#ffd9e6', '#d8f2ff']

    // ---- The board ---------------------------------------------------------------------------------------------------------
    const B = { x: 0, y: 13.4, z: -2.6, w: 13.4, h: 9 }
    m.box(0, 11.4, B.z, 15, 0.8, 2.6, '#c98f58', 'planks')
    const part = B.w / 3
    t.comes(() => {
      for (const s of [-1, 1]) m.box(s * 6.2, 11.8, B.z - 0.5, 0.7, 11.4, 0.7, '#8c5534', 'planks')
      m.box(0, B.y, B.z, B.w, B.h, 0.5, '#2f3a63')
      m.box(0, B.y + B.h, B.z, B.w + 0.8, 0.5, 0.9, '#a8683f', 'planks')
      m.box(0, B.y - 0.4, B.z, B.w + 0.8, 0.44, 0.9, '#a8683f', 'planks')
      for (const s of [-1, 1]) m.box(s * (B.w / 2 + 0.2), B.y, B.z, 0.44, B.h, 0.9, '#a8683f', 'planks')
    }, (b) => [b.x * 0.96 + 0.8, 12 + Math.abs(b.x) * 0.02 + b.w * 0.012, b.z + 1.4 - (b.y - 17) * 0.5], { needs: 5 })
    t.grows(() => {
      for (const [i, hex] of [TODO, DOING, DONE].entries()) {
        const x = (i - 1) * part
        m.box(x, B.y + 0.3, B.z + 0.27, part - 0.5, B.h - 0.7, 0.14, '#3b4876')
        m.box(x, B.y + B.h - 1.15, B.z + 0.36, part - 0.5, 0.74, 0.18, hex, 'flat', { glow: 0.2 })
        m.box(x - part / 2 + 0.9, B.y + B.h - 0.94, B.z + 0.48, 0.3, 0.3, 0.1, '#ffffff', 'flat')
        m.box(x + 0.1, B.y + B.h - 0.88, B.z + 0.48, 1.7 - i * 0.2, 0.2, 0.1, '#223057', 'flat')
      }
    }, 6)
    // The cards fly to their places. What is on them comes when they hang there.
    const cards = [[4, TODO], [3, DOING], [5, DONE]].flatMap(([n, hex], k) => Array.from({ length: n }, (_, i) => ({ x: (k - 1) * part, y: B.y + B.h - 2.36 - i * 1.3, hex, k, i })))
    const ringAt = (far, a, lift = 0) => [Math.cos(a) * far, lift, Math.sin(a) * far]
    t.comes(() => cards.forEach((c) => m.box(c.x, c.y, B.z + 0.46, part - 1, 1.12, 0.14, paper[(c.i + c.k) % 4])), () => {
      const a = r() * TAU,
        p = ringAt(14 + r() * 7, a, 3 + r() * 10)
      return p
    }, { how: 'space', needs: 8 })
    t.grows(() => cards.forEach((c, n) => {
      m.box(c.x - part / 2 + 0.64, c.y + 0.06, B.z + 0.56, 0.16, 1, 0.1, c.hex, 'flat', { glow: 0.16 })
      m.box(c.x - 0.1, c.y + 0.68, B.z + 0.56, 2 - ((n * 7) % 4) * 0.22, 0.16, 0.06, '#59607c', 'flat')
      m.box(c.x - 0.44, c.y + 0.34, B.z + 0.56, 1.3 - ((n * 5) % 3) * 0.24, 0.13, 0.06, '#a5abc0', 'flat')
      m.box(c.x + part / 2 - 1.02, c.y + 0.3, B.z + 0.58, 0.5, 0.5, 0.1, ['#ff9a72', '#b9ea4e', '#c6a7ff'][(n * 2) % 3], 'flat', { glow: 0.1 })
    }), 4)
    // One card goes from one column to the next, again and again.
    t.grows(() => m.at({ x: 0, y: B.y + 1.1, z: B.z + 0.9, group: 33 }, () => {
      m.box(0, 0, 0, part - 1, 1.12, 0.16, '#fff2b8')
      m.box(-part / 2 + 0.64, 0.06, 0.1, 0.16, 1, 0.1, DONE, 'flat', { glow: 0.3 })
      m.box(-0.1, 0.68, 0.1, 1.8, 0.16, 0.06, '#59607c', 'flat')
      m.box(-0.44, 0.34, 0.1, 1.1, 0.13, 0.06, '#a5abc0', 'flat')
      m.box(0, 1.12, 0, 0.3, 0.24, 0.4, '#ff5a4a')
    }), 6)
    lamp(-4, B.y + B.h - 1, B.z + 3, '#ffe0b0', 8, 0.5)
    lamp(4, B.y + B.h - 1, B.z + 3, '#ffe0b0', 8, 0.5)
    t.grows(() => {
      for (const s of [-1, 0, 1]) {
        m.box(s * 4.4, B.y + B.h + 0.5, B.z + 0.3, 0.16, 0.5, 0.16, '#2b2740')
        m.box(s * 4.4, B.y + B.h + 0.9, B.z + 0.8, 0.9, 0.3, 1.1, '#2b2740')
        m.box(s * 4.4, B.y + B.h + 0.8, B.z + 1, 0.7, 0.12, 0.7, C.warm, 'flat', { night: 1, air: true })
      }
    }, 5)

    // ---- The ring of cards -------------------------------------------------------------------------------------------------
    // As wide as the one of Saturn, and with a gap in it, too. Each row is one kind: done is what there is most of.
    const rows = [[15.5, DONE], [16.9, DONE], [18.3, DONE], [20.6, DOING], [22, TODO], [23.4, TODO]]
    m.at({ group: 32 }, () =>
      t.comes(
        () => {
          for (const [k, [far, hex]] of rows.entries()) {
            const n = Math.round(far * (t.cell > 1 ? 2.6 : 3.9))
            for (let i = 0; i < n; i++) {
              const a = ((i + (k % 2) * 0.5) / n) * TAU,
                s = 0.84 + r() * 0.3
              m.box(Math.cos(a) * far, -0.05 + (r() - 0.5) * 0.2, Math.sin(a) * far, 1.16 * s, 0.14, 1 * s, r() < 0.14 ? '#fffaf0' : hex, 'plain', { turn: turn(Y, -a + PI / 2), glow: 0.16 })
            }
          }
        },
        (b) => {
          const a = Math.atan2(b.z, b.x) + (r() - 0.5) * 0.5,
            far = 15 + r() * 10
          return [Math.cos(a) * far, (r() - 0.5) * 5.4, Math.sin(a) * far]
        },
        { how: 'space', needs: 8 },
      ),
    )
    // Before they have a color, they are only paper.
    t.m.list.forEach((b) => b.group === 32 && (b.soon = true))

    // ---- One very long chat ------------------------------------------------------------------------------------------------
    t.was((o) => {
      const x = -6.6
      for (let i = 0; i < 9; i++) o.box(x, top(x, 4.4) + 0.2 + Math.sin((i / 8) * PI) * 1.5, 3.6 + i * 0.24, 3, 0.5, 0.5, '#fffaf0', 'plain')
      o.disc(x, top(x, 4.4) + 0.1, 4.4, 0.5, 0.2, '#fffaf0')
      // It runs all the way down.
      let y = top(x, 5.6)
      for (let i = 0; i < 22; i++) {
        const z = 5.4 + i * 0.62,
          s = Math.hypot(x, z) / 12,
          next = s < 1 ? 12 * (1 - s ** 2.7) ** (1 / 2.7) : Math.min(y, 7) - (i - 9) * 0.2
        const dz = s < 1 ? z : Math.sqrt(Math.max(0, (12 * (1 - (Math.abs(next) / 12) ** 2.05) ** (1 / 2.05)) ** 2 - x * x)) + 0.5
        o.box(x, next + 0.1, dz, 2.9, 0.16, 0.9, '#fffaf0', 'plain', { turn: turn(X, s < 1 ? 0.34 + s * 0.5 : 1.3) })
        const mine = i % 3 === 0
        o.box(x + (mine ? 0.5 : -0.4), next + 0.24, dz + 0.06, 1.3 + ((i * 5) % 3) * 0.2, 0.12, 0.44, mine ? '#8ff0d2' : i % 3 === 1 ? '#ffb59a' : '#d3c4f5', 'flat', { turn: turn(X, s < 1 ? 0.34 + s * 0.5 : 1.3), glow: 0.05 })
        y = next
      }
    })

    // ---- Who did this, and why? --------------------------------------------------------------------------------------------
    const WX = 7.2,
      WZ = 2.6,
      wy = top(WX, WZ)
    const wall = (keep) => {
      for (let j = 0; j < 6; j++)
        for (let i = 0; i < 5; i++) {
          const hole = Math.hypot(i - 2.1 + (j & 1) * 0.3, (j - 2.6) * 0.9) < 1.5
          if (hole === keep) continue
          m.at({ x: WX, y: wy, z: WZ, angle: -0.5 }, () => m.box(-1.9 + i * 0.94 + (j & 1) * 0.3, j * 0.58 - 0.1, 0, 0.92, 0.57, 0.8, r.pick(['#e58f4a', '#d97a3c', '#f0a45c']), 'plain'))
        }
    }
    wall(true)
    t.comes(() => wall(false), () => [WX - 1.6 + r() * 2.6, top(WX - 1, WZ + 2) + 0.3, WZ + 1.3 + r() * 1.8], { how: 'ground', needs: 5 })
    t.was((o) => o.at({ x: WX - 0.2, y: wy + 4, z: WZ, angle: -0.4 }, () => text(o, '?', 0, 0, 0, 0.3, '#ffb65c', { glow: 0.5, look: 'flat' })))
    t.grows(() => m.at({ x: WX, y: wy, z: WZ + 0.1, angle: -0.5 }, () => {
      m.box(0, 1.1, 0.5, 1.9, 1.2, 0.12, '#fffaf0')
      m.box(-0.8, 1.14, 0.6, 0.14, 1.1, 0.08, DONE, 'flat', { glow: 0.3 })
      m.box(0.1, 1.86, 0.6, 1.1, 0.16, 0.06, '#59607c', 'flat')
      for (const [i, c] of ['#ff9a72', '#b9ea4e'].entries()) m.box(-0.3 + i * 0.56, 1.26, 0.6, 0.42, 0.42, 0.08, c, 'flat', { glow: 0.1 })
    }), 5)

    // ---- Done. Or is it? ---------------------------------------------------------------------------------------------------
    const HX = 3.4,
      HZ = 6.4,
      hy = top(HX, HZ)
    m.at({ x: HX, y: hy, z: HZ, angle: -0.2 }, () => {
      m.box(0, -0.3, 0, 3, 0.5, 2.4, '#d9cfc6', 'stone')
      bricks(m, 0, 0.2, 0, 2.6, 1, 2, ['#fff1cf', '#f5e3bb', '#ffe9c4'], { row: 0.5, long: 0.9 })
    })
    t.comes(() => m.at({ x: HX, y: hy, z: HZ, angle: -0.2 }, () => bricks(m, 0, 1.2, 0, 2.6, 1.2, 2, ['#fff1cf', '#f5e3bb', '#ffe9c4'], { row: 0.4, long: 0.9 })), () => [HX + 2 + r() * 1.6, top(HX + 2.4, HZ) + 0.3 + r() * 0.5, HZ - 0.4 + r() * 1.6], { how: 'ground', needs: 5 })
    t.grows(() => m.at({ x: HX, y: hy, z: HZ, angle: -0.2 }, () => {
      for (let i = 0; i < 4; i++) m.box(0, 2.4 + i * 0.36, 0, 3.2 - i * 0.74, 0.38, 2.6, i & 1 ? '#ff8a6b' : '#ff7a5c', 'tiles')
      m.box(0.5, 0.2, 1.04, 0.7, 1.3, 0.12, '#8c5534')
      m.box(-0.6, 0.9, 1.04, 0.7, 0.7, 0.1, C.warm, 'flat', { night: 0.9 })
    }), 5)
    m.at({ x: HX - 2.1, y: hy, z: HZ + 0.6 }, () => {
      m.box(0, -0.3, 0, 0.16, 4.4, 0.16, '#fff6e2')
      m.at({ group: 34, x: 0.1, y: 3 }, () => {
        for (let i = 0; i < 4; i++) m.box(0.24 + i * 0.46, 0, 0, 0.47, 1.05, 0.1, DONE, 'plain', { glow: 0.12 })
        for (const [a, b] of [[0.5, 0.46], [0.68, 0.3], [0.86, 0.46], [1.04, 0.62], [1.22, 0.78]]) m.box(a, b - 0.1, 0.08, 0.2, 0.2, 0.06, '#223057', 'flat')
      })
    })

    // ---- All around --------------------------------------------------------------------------------------------------------
    const palm = ['#4fb3a2', '#6fd0b0', '#3a9a86']
    for (const [x, z, s, k] of [[-7.8, -1.4, 1, 'round'], [8.4, -1.6, 1.1, 'round'], [-8.4, 1.4, 0.7, 'round'], [-3.2, 8, 0.7, 'round'], [0.2, 8.4, 0.6, 'round'], [-5, -7, 1, 'pine'], [5.2, -7, 1.1, 'pine']]) tree(m, x, top(x, z) - 0.1, z, { size: s, kind: k, leaves: palm, wood: '#8c5534' })
    post(t, -2.6, 7, {})
    post(t, 6.2, 5.6, {})
    t.scatter(24, (pen, i) => {
      if (i % 3 === 0) return tree(pen, 0, 0, 0, { size: 0.6 + r() * 0.5, leaves: palm, wood: '#8c5534' })
      // A cactus.
      const h = 1.2 + r() * 1.2
      pen.box(0, 0, 0, 0.5, h, 0.5, '#4fb3a2')
      pen.box(0.5, h * 0.4, 0, 0.5, 0.3, 0.34, '#4fb3a2')
      pen.box(0.62, h * 0.4, 0, 0.3, 0.8, 0.34, '#4fb3a2')
      pen.box(0, h, 0, 0.24, 0.2, 0.24, '#ff8fbd')
    })
    void spin
    void Z
    void mix

    t.crew.push(
      { at: [-2.6, top(-2.6, 2.4), 2.4], sign: 0, act: 'stand', look: 1, then: { at: [-4.4, 12.2, -0.6], act: 'hammer', look: 0 } },
      { at: [-1, top(-1, 3.4), 3.4], sign: 1, act: 'walk', path: [[-1, 3.4], [1.6, 2.2]], then: { at: [0.2, 12.2, -0.4], act: 'wave' } },
      { at: [1.4, top(1.4, 4.4), 4.4], sign: 2, act: 'stand', look: -1, then: { at: [4.2, 12.2, -0.6], act: 'cheer' } },
      { at: [-4.4, top(-4.4, 5.6), 5.6], sign: 1, act: 'read', look: -1, then: { act: 'carry', path: [[-4.4, 5.6], [-3, 1.4]], load: '#fff2b8' } },
      { at: [5.8, top(5.8, 4), 4], sign: 0, act: 'stand', look: 1, then: { act: 'wave' } },
      { at: [1.4, top(1.4, 7.2), 7.2], sign: 2, act: 'cheer', then: { act: 'cheer' } },
      { at: [-7, top(-7, 2.2), 2.2], sign: 0, act: 'walk', path: [[-7, 2.2], [-5, 3.2]], then: { act: 'walk', path: [[-7, 2.2], [-2.8, 4.4]] } },
    )
    t.spots.chat = [-6.6, top(-6.6, 4.6) + 2.4, 4.6]
    t.spots.who = [WX, wy + 4.4, WZ]
    t.spots.done = [HX - 1.2, hy + 4.4, HZ + 0.6]
    const tilt = spin(turn(Z, 0.3), turn(X, 0.16))
    return {
      moves: (s, on) => {
        const k = (s * 0.16) % 1,
          go = Fl.math.smooth(0.2, 0.55, k)
        return [
          [32, { turn: spin(tilt, turn(Y, s * (0.05 + 0.03 * on))) }],
          [33, { move: [mix(0, part, go), Math.sin(go * PI) * 0.5, Math.sin(go * PI) * 0.8], turn: turn(Z, Math.sin(go * PI * 2) * -0.16), size: on > 0.98 ? Fl.math.clamp(Math.min(k * 14, (1 - k) * 14)) : 0, pivot: [0, B.y + 1.6, B.z + 0.9] }],
          [34, { turn: turn(Y, Math.sin(s * 2.1) * 0.18 - 0.1), pivot: [HX - 2, 0, HZ + 0.6] }],
        ]
      },
    }
  },
})
