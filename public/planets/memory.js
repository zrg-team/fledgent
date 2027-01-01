/**
 * "I told you last week!" What each of them remembers lies in a box of its own, and most of it drifts in space. When
 * there is one memory for everybody, all of it flies into one library.
 */
Fl.plans.push({
  id: 'memory',
  face: 0,
  seed: 23,
  air: '#c3a2ff',
  heart: [0, 14, 1.4],
  // Where Fledgent comes down, and with what.
  help: { x: -5.9, z: 8.1, y: 1.9, tool: 'memory' },
  paint(t) {
    const soft = Fl.planet.hills(23)
    return (x, y, z, up) => {
      const n = soft(x * 0.16, y * 0.16, z * 0.16) * 0.7 + soft(x * 0.43, y * 0.43, z * 0.43) * 0.3
      if (up && y > 7.4) return n > 0.55 ? '#b98be6' : n > 0.43 ? '#a679dc' : '#966ad0'
      return n > 0.62 ? '#e7a7d6' : n > 0.53 ? '#8a63cc' : n > 0.4 ? '#6a4fb6' : '#54409c'
    }
  },
  draw(t) {
    const { m, r, top, lamp } = t,
      { turn, spin, PI, mix } = Fl.math,
      { C, Y, Z, text, tree, post } = Fl.shapes
    const books = ['#ff7a5c', '#ffc84a', '#79e2c1', '#5bb7ff', '#ff8fbd', '#c9f55c', '#fff1cf', '#a57bff', '#e2503f', '#2f9f97']
    const F = 12 // the floor

    // ---- The library ---------------------------------------------------------------------------------------------------
    m.disc(0, F - 0.3, -0.6, 7.2, 0.6, '#d8cde6', 'stone', { cell: 0.8 })
    m.disc(0, F + 0.3, -0.6, 6.5, 0.4, '#efe7f4', 'stone', { cell: 0.8 })
    const floor = F + 0.7,
      SHELVES = 9,
      RING = 5.5
    for (let i = 0; i <= SHELVES; i++) {
      // Half a circle that is open to the front.
      const a = mix(-0.28, PI + 0.28, i / SHELVES),
        x = Math.cos(a) * (RING + 0.1),
        z = -0.6 - Math.sin(a) * (RING + 0.1)
      m.box(x, floor, z, 0.66, 7, 0.66, '#f6eefb', 'plain', { turn: turn(Y, a) })
      m.box(x, floor, z, 0.96, 0.5, 0.96, '#d8cde6', 'plain', { turn: turn(Y, a) })
      m.box(x, floor + 6.9, z, 1, 0.5, 1, '#ffd98a', 'plain', { turn: turn(Y, a) })
    }
    const at = (i) => mix(-0.28, PI + 0.28, (i + 0.5) / SHELVES)
    for (let i = 0; i < SHELVES; i++) {
      const a = at(i)
      m.at({ x: Math.cos(a) * RING, y: floor, z: -0.6 - Math.sin(a) * RING, angle: a - PI / 2 }, () => {
        m.box(0, 0, -0.42, 1.78, 6.9, 0.16, '#5d3b6b')
        for (let k = 0; k <= 4; k++) m.box(0, k * 1.7, 0, 1.78, 0.16, 0.92, '#8a5a8f', 'planks')
      })
    }
    // Every book has its place there. Before, it drifts somewhere around the planet.
    t.comes(
      () => {
        for (let i = 0; i < SHELVES; i++) {
          const a = at(i)
          m.at({ x: Math.cos(a) * RING, y: floor, z: -0.6 - Math.sin(a) * RING, angle: a - PI / 2 }, () => {
            for (let k = 0; k < 4; k++)
              for (let x = -0.76; x < 0.68; ) {
                const w = 0.24 + r() * 0.16
                if (r() < 0.93) m.box(x + w / 2, k * 1.7 + 0.16, 0.06, w * 0.94, 0.95 + r() * 0.42, 0.72, r.pick(books))
                x += w
              }
          })
        }
      },
      () => {
        const a = r() * PI * 2,
          up = mix(-0.25, 1, r() ** 0.8),
          far = 15 + r() * 6.5,
          s = Math.sqrt(Math.max(0, 1 - up * up * 0.8))
        return [Math.cos(a) * s * far, 2 + up * far * 1.05, Math.sin(a) * s * far * 0.8]
      },
      { how: 'space', needs: 9 },
    )
    // A roof of golden ribs, with a lantern.
    t.grows(() => {
      for (let i = 0; i < 7; i++) {
        const a = mix(-0.16, PI + 0.16, i / 6)
        for (let k = 0; k < 7; k++) {
          const u = (k / 7) * (PI / 2),
            v = ((k + 1) / 7) * (PI / 2),
            p = (w) => [Math.cos(a) * Math.cos(w) * RING, floor + 7.3 + Math.sin(w) * 3.9, -0.6 - Math.sin(a) * Math.cos(w) * RING],
            [A, B] = [p(u), p(v)],
            d = Fl.math.sub(B, A),
            long = Math.hypot(...d),
            side = Fl.math.cross([0, 1, 0], Fl.math.unit(d))
          m.box((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - long / 2, (A[2] + B[2]) / 2, 0.26, long * 1.06, 0.26, '#ffd06a', 'plain', { turn: turn(side, Math.acos(Fl.math.clamp(d[1] / long, -1, 1))), glow: 0.06 })
        }
      }
      m.disc(0, floor + 11, -0.6, 0.9, 0.3, '#ffd06a', 'plain', { cell: 0.3 })
      m.disc(0, floor + 11.3, -0.6, 0.6, 1, '#fff0b8', 'flat', { glow: 0.5, cell: 0.3 })
      m.disc(0, floor + 12.3, -0.6, 0.8, 0.3, '#ffd06a', 'plain', { cell: 0.3 })
      for (let i = 0; i < 18; i++) {
        const a = mix(-0.28, PI + 0.28, i / 17)
        m.box(Math.cos(a) * (RING + 0.1), floor + 7.35, -0.6 - Math.sin(a) * (RING + 0.1), 1.24, 0.34, 0.9, i & 1 ? '#f6eefb' : '#e8dbf2', 'plain', { turn: turn(Y, a + PI / 2) })
      }
    }, 7)

    // ---- The one book in the middle ---------------------------------------------------------------------------------------
    m.disc(0, floor, 0, 1.5, 0.3, '#d8cde6', 'stone', { cell: 0.3 })
    m.disc(0, floor + 0.3, 0, 0.7, 1.3, '#f6eefb', 'plain', { cell: 0.28 })
    t.grows(() => {
      m.at({ y: floor + 2, z: 0.1, group: 24 }, () => {
        for (const s of [-1, 1]) {
          m.box(s * 1.02, 0, 0, 2, 0.16, 2.5, '#7a4bb0', 'plain', { turn: turn(Z, s * 0.24) })
          m.box(s * 1, 0.16, 0, 1.84, 0.2, 2.3, '#fffaf0', 'plain', { turn: turn(Z, s * 0.24), glow: 0.1 })
          for (let i = 0; i < 5; i++) m.box(s * 1, 0.36, -0.8 + i * 0.4, 1.3 - ((i * 7) % 3) * 0.25, 0.05, 0.13, i === 2 ? '#79e2c1' : '#b9a3dc', 'flat', { turn: turn(Z, s * 0.24), glow: i === 2 ? 0.5 : 0.05 })
        }
      })
    }, 7)
    lamp(0, floor + 3.6, 1.2, '#ffd9a0', 9, 0.9)
    lamp(-3.4, floor + 4, -1.6, '#ffc27a', 6, 0.5)
    lamp(3.4, floor + 4, -1.6, '#ffc27a', 6, 0.5)

    // ---- Three boxes, one for each, and a fence around all of them --------------------------------------------------------
    const box = (o, x, z, angle, hex, n) => {
      const y = top(x, z)
      o.at({ x, y, z, angle }, () => {
        o.box(0, 0, 0, 2.5, 0.2, 1.3, '#4b3a66', 'planks')
        for (const s of [-1, 1]) o.box(s * 1.2, 0, 0, 0.2, 3.1, 1.2, hex)
        o.box(0, 2.9, 0, 2.7, 0.24, 1.4, hex)
        o.box(0, 1.5, 0, 2.3, 0.14, 1.1, '#6b4a80', 'planks')
        o.box(0, 0, -0.52, 2.4, 2.9, 0.14, '#3b2c55')
        for (let i = 0; i < n; i++) o.box(-0.9 + (i % 5) * 0.4, i < 5 ? 0.2 : 1.64, 0, 0.3, 0.8 + ((i * 5) % 3) * 0.14, 0.8, hex, 'plain', { turn: i % 4 === 3 ? turn(Z, 0.22) : undefined })
        for (let i = -2; i <= 2; i++) {
          o.box(i * 0.86, 0, 1.9, 0.3, 1.1, 0.16, '#cfc3e0')
          o.box(i * 0.86, 1.1, 1.9, 0.16, 0.16, 0.14, '#cfc3e0')
        }
        o.box(0, 0.44, 1.84, 3.8, 0.18, 0.1, '#b9abd0')
      })
    }
    t.was((o) => {
      box(o, -5.3, 4.6, 0.5, '#ff8a62', 8)
      box(o, 5.2, 4.9, -0.5, '#b9ea4e', 4)
      box(o, 0.2, 6.6, 0, '#c6a7ff', 0)
      // A spider has moved into the third one.
      for (const [x, y, w] of [[-0.5, 1.9, 0.9], [-0.3, 2.3, 0.6]]) o.box(0.2 + x, top(0.2, 6.6) + y, 7, w, 0.04, 0.04, '#ffffff', 'flat', { turn: turn(Z, 0.5), glow: 0.1 })
    })

    // ---- Two truths about one port ------------------------------------------------------------------------------------------
    const SX = -7.8,
      SZ = 0.6,
      sy = top(SX, SZ)
    m.box(SX, sy - 0.4, SZ, 0.34, 4.9, 0.34, '#7a4630', 'planks')
    m.box(SX, sy - 0.2, SZ, 1, 0.5, 1, '#d8cde6', 'stone')
    const arrow = (o, y, word, s, hex, tilt, more = {}) =>
      o.at({ x: SX, y: sy + y, z: SZ + 0.3 }, () => {
        o.box(s * 0.3, 0, 0, 3.3, 1.1, 0.24, hex, 'planks', { turn: turn(Z, tilt), ...more })
        o.box(s * 2.1, 0.2, 0, 0.7, 0.7, 0.24, hex, 'planks', { turn: turn(Z, tilt + PI / 4), ...more })
        text(o, word, s * 0.3, 0.19, 0.16, 0.145, '#2b2740', { turn: turn(Z, tilt), look: 'flat', ...more })
      })
    t.was((o) => {
      arrow(o, 3.2, '3000', 1, '#ffb08e', 0.07)
      arrow(o, 1.8, '8080', -1, '#d3f487', -0.08)
    })
    t.grows(() => arrow(m, 2.7, '3000', 1, '#8ff0d2', 0, { glow: 0.08 }))

    // ---- Where a new session begins ------------------------------------------------------------------------------------------
    const DX = 7.9,
      DZ = 0.9,
      dy = top(DX, DZ)
    m.at({ x: DX, y: dy, z: DZ, angle: -0.35 }, () => {
      m.box(0, -0.3, 0.2, 3, 0.5, 2.2, '#d8cde6', 'stone')
      for (const s of [-1, 1]) m.box(s * 1, 0.2, 0, 0.34, 3.6, 0.5, '#f6eefb')
      m.box(0, 3.7, 0, 2.7, 0.44, 0.7, '#ffd06a')
      m.box(0, 0.2, -0.1, 1.7, 3.5, 0.16, '#2c2350')
      m.box(0, 0.2, 1, 1.5, 0.08, 0.8, '#ff8fbd')
    })
    t.was((o) => o.at({ x: DX, y: dy, z: DZ, angle: -0.35 }, () => text(o, '0', 0, 1.1, 0.1, 0.34, '#8d86a3', { look: 'flat' })))
    t.grows(() => m.at({ x: DX, y: dy, z: DZ, angle: -0.35 }, () => {
      m.box(0, 0.3, 0.02, 1.5, 3.3, 0.1, '#a9ffe2', 'flat', { glow: 0.3 })
      for (let i = 0; i < 4; i++) m.box(-0.1 + (i & 1) * 0.12, 1 + i * 0.5, 0.12, 0.9 - (i % 3) * 0.16, 0.16, 0.06, '#2f9f97', 'flat')
    }))
    lamp(DX - 0.4, dy + 2, DZ + 1.4, '#8ff0d2', 4, 0.6)

    // ---- All around ----------------------------------------------------------------------------------------------------------
    const cherry = ['#ff9fce', '#ffc1de', '#f27fb8']
    for (const [x, z, s] of [[-6.4, -6, 1.3], [6.6, -5.8, 1.2], [-8.6, -2.6, 1], [8.8, -2.4, 0.9], [-3.6, 8.2, 0.8], [3.9, 8.1, 0.85]]) tree(m, x, top(x, z) - 0.1, z, { size: s, leaves: cherry, wood: '#5b3b54' })
    post(t, -2.5, 7.9, { color: '#ffc8a0' })
    post(t, 2.7, 7.9, { color: '#ffc8a0' })
    t.scatter(28, (pen, i) => (i % 4 ? tree(pen, 0, 0, 0, { size: 0.7 + r() * 0.6, leaves: cherry, wood: '#5b3b54' }) : pen.box(0, 0, 0, 1 + r(), 1.1 + r() * 1.4, 1, r.pick(['#8a63cc', '#e7a7d6', '#6a4fb6']), 'rock', { turn: turn(Y, r() * 3) })))

    t.crew.push(
      { at: [-3.1, top(-3.1, 5.4), 5.4], sign: 0, act: 'argue', look: 1, then: { at: [-2.2, floor, 1.9], act: 'read' } },
      { at: [-5.8, top(-5.8, 6.8), 6.8], sign: 0, act: 'stand', look: 1, then: { at: [-3.9, floor, 0.6], act: 'carry', path: [[-3.9, 0.6], [-2.4, 3.4]], load: '#ff7a5c' } },
      { at: [3.1, top(3.1, 5.8), 5.8], sign: 1, act: 'argue', look: -1, then: { at: [2.2, floor, 1.9], act: 'read' } },
      { at: [6.1, top(6.1, 6.7), 6.7], sign: 1, act: 'stand', look: -1, then: { at: [3.9, floor, 0.8], act: 'carry', path: [[3.9, 0.8], [2.5, 3.6]], load: '#5bb7ff' } },
      { at: [1.5, top(1.5, 8.2), 8.2], sign: 2, act: 'stand', then: { at: [0.2, top(0.2, 6.2), 6.2], act: 'cheer' } },
      { at: [6.9, top(6.9, 2.7), 2.7], sign: 2, act: 'stand', look: 1, then: { act: 'wave' } },
      { at: [-6.6, top(-6.6, 2.2), 2.2], sign: 1, act: 'walk', path: [[-6.6, 2.2], [-4.4, 2.9]], then: { act: 'wave' } },
    )
    t.spots.told = [0, top(0, 6) + 3.4, 6.4]
    t.spots.start = [DX, dy + 3.2, DZ]
    t.spots.truth = [SX, sy + 4, SZ]
    // A cold moon, far outside.
    t.moon(82, 21, 1.9, ['#8f7fd0', '#b6a4ea', '#dccff8', '#f3b6dd'])
    return {
      moves: (s) => [[82, { turn: spin(turn(Z, -0.3), turn(Y, 3.6 - s * 0.13)) }], [24, { move: [0, Math.sin(s * 1.1) * 0.16 + 0.1, 0], turn: turn(Y, Math.sin(s * 0.5) * 0.12), pivot: [0, floor + 2, 0.1] }]],
    }
  },
})
