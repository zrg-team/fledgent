/**
 * What a project becomes in the village. Its name and its idea decide which one: a shop, a giant phone, a globe.
 * Each `draw` fills a plot of 12 by 11 around 0, 0, and may have parts that move in groups of their own.
 */
Fl.works = (() => {
  const { turn, spin, PI, TAU, random, clamp, smooth } = Fl.math
  const C = {
    coral: '#ff7a5c', red: '#e2503f', gold: '#ffc84a', lime: '#c9f55c', mint: '#79e2c1', teal: '#2f9f97', sky: '#5bb7ff',
    blue: '#3a78d8', navy: '#25335f', violet: '#a57bff', plum: '#6a47a8', pink: '#ff8fbd', cream: '#fff1cf', white: '#ffffff',
    ink: '#2b2740', stone: '#d9cfc6', grey: '#9aa0b4', steel: '#6d7690', wood: '#b8683a', beam: '#7a4630', plank: '#e6bd82',
    warm: '#ffd766', bread: '#e6a04e',
  }
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1]
  let r = random(3)

  /** A wall of bricks that can be laid one after the other. */
  function bricks(m, x, y, z, w, h, d, tones, { row = 0.5, long = 1.1, look = 'plain' } = {}) {
    const rows = Math.max(1, Math.round(h / row)),
      t = h / rows
    for (let i = 0; i < rows; i++) {
      const b = y + i * t
      m.box(x, b, z, w - 0.44, t, d - 0.44, tones[0])
      const lay = (n, side, along) => {
        for (let k = 0; k < n; k++) {
          const c = tones[(k + i * 2 + (r() < 0.25 ? 1 : 0)) % tones.length],
            len = (along ? w : d - 0.6) / n,
            at = -(along ? w : d - 0.6) / 2 + (k + 0.5) * len
          if (along) m.box(x + at, b, z + (side * (d - 0.3)) / 2, len * 0.975, t * 0.965, 0.3, c, look)
          else m.box(x + (side * (w - 0.3)) / 2, b, z + at, 0.3, t * 0.965, len * 0.975, c, look)
        }
      }
      for (const s of [-1, 1]) {
        lay(Math.max(1, Math.round(w / long)), s, true)
        lay(Math.max(1, Math.round((d - 0.6) / long)), s, false)
      }
    }
  }
  /** A round plate that stands upright and looks to the front. */
  function dial(m, x, y, z, R, deep, hex, look = 'plain', more = {}) {
    const cell = more.cell ?? 0.3,
      n = Math.round((R * 2) / cell),
      s = (R * 2) / n
    for (let i = 0; i < n; i++) {
      const v = -R + (i + 0.5) * s,
        half = Math.round(Math.sqrt(Math.max(0, R * R - v * v)) / s) * s
      if (half > 0) m.box(x, y + v - s / 2, z, half * 2, s * 1.001, deep, hex, look, more)
    }
  }
  /** Boxes in a circle. `flat` lies on the ground, otherwise it stands. */
  function ring(m, x, y, z, R, n, [w, h, d], color, { flat, from = 0, to = TAU, look = 'plain', ...more } = {}) {
    for (let i = 0; i < n; i++) {
      const a = from + ((i + 0.5) / n) * (to - from),
        c = typeof color === 'function' ? color(i, a) : color
      if (flat) m.box(x + Math.cos(a) * R, y, z + Math.sin(a) * R, w, h, d, c, look, { ...more, turn: turn(Y, -a) })
      else m.box(x + Math.cos(a) * R, y + Math.sin(a) * R - h / 2, z, w, h, d, c, look, { ...more, turn: turn(Z, a) })
    }
  }
  const window_ = (m, x, y, z, w, h, side) => {
    const deep = side ? w : 0.14,
      wide = side ? 0.14 : w
    m.box(x, y - 0.1, z, wide + (side ? 0 : 0.24), h + 0.2, deep + (side ? 0.24 : 0), C.beam)
    m.box(x + (side ?? 0) * 0.06, y, z + (side ? 0 : 0.06), wide, h, deep, C.warm, 'flat', { night: 0.85, glow: 0.1 })
  }
  function awning(m, y, z, w, color, deep = 1.3) {
    const n = Math.round(w / 0.62) | 1,
      s = w / n
    for (let i = 0; i < n; i++) {
      const c = i & 1 ? C.cream : color,
        x = -w / 2 + (i + 0.5) * s
      m.box(x, y, z, s, 0.14, deep * 0.5, c)
      m.box(x, y - 0.16, z + deep * 0.42, s, 0.14, deep * 0.5, c)
      m.box(x, y - 0.5, z + deep * 0.68, s, 0.4, 0.12, c)
    }
  }
  function scaffold(m, x, y, z, w, h, color = C.beam) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(x + (a * w) / 2, y, z + (b * w) / 2, 0.24, h, 0.24, color, 'planks')
    const n = Math.round(h / 1.5),
      tilt = Math.atan2(h / n, w)
    for (let i = 0; i < n; i++)
      for (const b of [-1, 1]) {
        const c = y + ((i + 0.5) * h) / n,
          len = Math.hypot(w, h / n)
        m.box(x, c - 0.06, z + (b * w) / 2, len, 0.12, 0.12, C.wood, 'plain', { turn: turn(Z, i & 1 ? tilt : -tilt) })
        m.box(x + (b * w) / 2, c - 0.06, z, 0.12, 0.12, len, C.wood, 'plain', { turn: turn(X, i & 1 ? tilt : -tilt) })
      }
  }
  /** A figure out of a small pixel map: one letter is one color. */
  function sprite(m, rows, colors, { x = 0, y = 0, z = 0, size = 0.2, deep = 0.2, ...more }) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; ) {
        const c = row[i]
        let n = 1
        while (row[i + n] === c) n++
        if (colors[c])
          m.box(x + (i + n / 2 - row.length / 2) * size, y + (rows.length - 1 - j) * size, z, n * size, size * 1.001, deep, colors[c], 'flat', more)
        i += n
      }
    })
  }
  const bob = (t, speed, much, at = 0) => [0, Math.sin(t * speed + at) * much, 0]

  /** The plot itself: a stone floor, four lamps and the name in front. */
  function plot(m, name, tone = C.stone) {
    for (let x = -5; x <= 5; x += 2) for (let z = -4; z <= 4; z += 2) m.box(x * 0.96, 0, z * 1.02, 1.9, 0.3, 2.02, (x + z) & 2 ? tone : '#e8dfd6', 'stone')
    const { width } = Fl.letters.dots(name, 14),
      size = Math.min(0.165, 9 / width),
      w = width * size + 0.7,
      h = size * 7 + 0.5
    // High enough that one can read it over the heads of the Bits.
    const y = 1.5
    for (const a of [-1, 1]) m.box(a * (w / 2 - 0.4), 0.3, 4.72, 0.24, y, 0.24, C.beam)
    m.box(0, y, 4.72, w, h, 0.24, C.ink)
    m.box(0, y - 0.06, 4.72, w + 0.2, 0.12, 0.34, C.wood)
    m.box(0, y + h, 4.72, w + 0.2, 0.12, 0.34, C.wood)
    Fl.letters.write(m, name, { y: y + 0.25, z: 4.9, size, deep: 0.16, color: C.lime, glow: 0.2, most: 14 })
    for (const a of [-1, 1]) {
      m.box(a * 5.4, 0.3, 4.6, 0.2, 1.7, 0.2, C.ink)
      m.box(a * 5.4, 2, 4.6, 0.42, 0.46, 0.42, C.warm, 'flat', { night: 1, glow: 0.2, air: true })
      m.box(a * 5.4, 2.46, 4.6, 0.6, 0.14, 0.6, C.ink)
    }
  }

  const list = [
    {
      id: 'bakery',
      words: /bak|bread|loaf|cake|caf[eé]|coffee|restaurant|food|recipe|cook|kitchen|pizza|dinner|menu|lunch/,
      what: 'a bakery',
      lines: ['Fresh out of the oven. Do not touch prod.', 'It needs more butter. Trust me.', 'Crumb-driven development.', 'The loaf passed all tests.'],
      draw(m) {
        const wall = ['#fbe3b8', '#f7d7a2', '#fff0cd']
        bricks(m, 0, 0.3, -0.9, 8.4, 3.1, 5.6, wall)
        for (const a of [-1, 1]) {
          m.box(a * 4.2, 0.3, 1.86, 0.36, 3.2, 0.36, C.beam, 'planks')
          window_(m, a * 2.6, 1, 1.92, 2, 1.5)
          window_(m, a * 4.2, 1.2, -1, 1.5, 1.2, a)
        }
        m.box(0, 0.3, 1.9, 1.7, 2.5, 0.2, C.beam)
        m.box(0, 0.3, 2, 1.4, 2.2, 0.14, C.red, 'planks')
        m.box(0, 1.5, 2.08, 0.9, 0.8, 0.1, C.warm, 'flat', { night: 0.9, glow: 0.15 })
        awning(m, 3.2, 2.3, 8.8, C.coral)
        m.box(0, 3.4, -0.9, 9, 0.36, 6.2, C.wood, 'planks')
        for (let i = 0; i < 5; i++) for (let k = 0; k < 8; k++) for (const a of [-1, 1]) m.box(-3.95 + k * 1.13, 3.7 + i * 0.36, -0.9 + a * (2.9 - i * 0.62), 1.11, 0.4, 0.74, ['#c8503c', '#e2674a', '#d65a42'][(k + i) % 3], 'tiles')
        m.box(0, 5.3, -0.9, 9, 0.3, 0.8, '#a8402f', 'tiles')
        bricks(m, 3, 4, -2.2, 1.2, 3.2, 1.2, ['#a55a45', '#b8674f'], { long: 0.6 })
        m.box(3, 7.2, -2.2, 1.5, 0.3, 1.5, C.plank)
        // The loaf that everybody can see from far away.
        const crust = ['#c97b34', '#dd9444', '#eeb062', '#f6c57d']
        m.at({ y: 5.6, z: -0.9, x: -0.6, group: 2 }, () => {
          for (let i = -8; i <= 8; i++) {
            const u = i / 8.6,
              R = 1.75 * Math.sqrt(1 - u * u) + 0.1,
              cut = (i + 9) % 4 === 0
            for (let j = 0; j < 6; j++) {
              const v = (j + 0.5) / 6,
                w = R * Math.sqrt(1 - (v * 1.02) ** 2)
              m.box(i * 0.4, 0.3 + j * 0.34 * (0.6 + 0.4 * (R / 1.8)), 0, 0.41, 0.36, w * 2, cut && j > 2 ? C.cream : crust[Math.min(3, j >> 1) + (i & 1 && j > 3 ? -1 : 0)])
            }
          }
          for (const [x, h] of [[-1.2, 0], [0, 0.5], [1.2, 0.2]]) for (let i = 0; i < 4; i++) m.box(x + (i & 1) * 0.22, 2.9 + h + i * 0.4, 0, 0.24, 0.36, 0.24, C.white, 'flat', { air: true })
        })
        for (const [x, z] of [[-4, 3.6], [4, 3.6]]) {
          m.box(x, 0.3, z, 0.16, 2.2, 0.16, C.beam)
          m.box(x, 0.95, z, 1.1, 0.12, 1.1, C.plank)
          for (let i = 0; i < 3; i++) m.box(x, 2.3 + i * 0.2, z, 2 - i * 0.6, 0.22, 2 - i * 0.6, i & 1 ? C.cream : C.coral)
        }
        return {
          smoke: [[3, 7.6, -2.2]],
          lamps: [[-2.6, 1.8, 2.8], [2.6, 1.8, 2.8]],
          moves: (t) => [[2, { move: bob(t, 2.1, 0.14), turn: turn(Z, Math.sin(t * 1.3) * 0.035), pivot: [-0.6, 5.6, -0.9] }]],
        }
      },
    },
    {
      id: 'arcade',
      words: /gam|arcade|play|puzzle|chess|quiz|score|level|toy|fun/,
      what: 'an arcade machine',
      lines: ['One more level, then I refactor.', 'Insert coin. Or a prompt.', 'It is not cheating, it is a test fixture.', 'High score: zero bugs.'],
      draw(m) {
        const side = [C.plum, '#7c56be']
        for (const a of [-1, 1]) {
          for (let i = 0; i < 20; i++) {
            const y = 0.3 + i * 0.5,
              deep = i < 6 ? 5.2 : i < 8 ? 6 : i < 16 ? 3.9 - (i - 8) * 0.06 : 5
            const back = -2.6
            m.box(a * 3, y, back + deep / 2, 0.5, 0.5, deep, side[(i >> 1) & 1])
            if (i % 5 === 2) m.box(a * 3.28, y, back + deep / 2, 0.1, 0.5, deep * 0.8, C.lime, 'flat', { glow: 0.18 })
          }
        }
        for (let i = 0; i < 6; i++) m.box(0, 0.3 + i * 0.5, -0.2, 5.6, 0.48, 4.8, i & 1 ? '#3b2f6b' : '#453779')
        m.box(0, 0.8, 2.24, 1.6, 1.5, 0.1, C.ink)
        for (const a of [-0.36, 0.36]) m.box(a, 1.4, 2.32, 0.32, 0.5, 0.08, C.coral, 'flat', { glow: 0.5 })
        // The desk with a stick and buttons.
        for (let i = 0; i < 4; i++) m.box(0, 3.3 + i * 0.16, 2.9 - i * 0.62, 5.6, 0.34, 0.64, i & 1 ? '#5a45a0' : '#6650b4')
        for (let i = 0; i < 4; i++) m.box(0.5 + (i % 2) * 0.9, 3.72 + (i < 2 ? 0 : 0.12), i < 2 ? 2.55 : 1.85, 0.6, 0.24, 0.5, [C.coral, C.gold, C.sky, C.lime][i], 'flat', { glow: 0.35 })
        m.box(-1.5, 3.6, 2.3, 1.2, 0.2, 1, C.ink)
        m.at({ x: -1.5, y: 3.8, z: 2.3, group: 2 }, () => {
          m.box(0, 0, 0, 0.2, 1.1, 0.2, C.grey)
          m.box(0, 1, 0, 0.62, 0.62, 0.62, C.red)
          m.box(0, 1.08, 0, 0.74, 0.46, 0.46, C.red)
        })
        // The screen, with a game that runs.
        for (let i = 0; i < 9; i++) m.box(0, 4.1 + i * 0.5, -0.6 - i * 0.05, 5.5, 0.5, 0.5, '#0b1030')
        const stars = random(9)
        for (let i = 0; i < 26; i++) m.box(-2.4 + stars() * 4.8, 4.3 + stars() * 3.9, -0.28, 0.08, 0.08, 0.1, C.white, 'flat', { glow: 0.6 })
        const alien = ['..#..#..', '...##...', '.######.', '##.##.##', '########', '#.#..#.#', '..#..#..']
        for (const [i, c] of [C.mint, C.pink, C.gold].entries())
          sprite(m, alien, { '#': c }, { x: -1.6 + i * 1.6, y: 6.7 - (i & 1) * 0.3, z: -0.2, size: 0.15, deep: 0.16, glow: 0.65, group: 3 })
        sprite(m, ['...#...', '..###..', '#######', '#######'], { '#': C.lime }, { y: 4.5, z: -0.2, size: 0.17, deep: 0.16, glow: 0.7, group: 4 })
        m.box(0, 5.3, -0.2, 0.12, 0.5, 0.14, C.warm, 'flat', { glow: 1, group: 5 })
        // The sign on top with lights around.
        m.box(0, 8.6, -0.3, 5.6, 1.6, 3.4, '#453779')
        Fl.letters.write(m, 'PLAY', { y: 8.86, z: 1.5, size: 0.17, deep: 0.16, color: C.gold, glow: 0.6 })
        for (let i = 0; i < 12; i++) for (const y of [8.62, 10.06]) m.box(-2.6 + i * 0.473, y, 1.46, 0.18, 0.18, 0.16, i & 1 ? C.coral : C.sky, 'flat', { glow: 0.7 })
        m.at({ y: 12, z: -0.3, group: 6 }, () => {
          dial(m, 0, 0, 0, 1.15, 0.34, C.gold, 'plain', { shine: 1, glow: 0.1 })
          dial(m, 0, 0, 0, 0.85, 0.44, '#ffe08a', 'plain', { shine: 1, glow: 0.1 })
          m.box(-0.22, -0.4, 0, 0.18, 0.8, 0.54, '#c98a1c')
          m.box(0.16, -0.4, 0, 0.36, 0.18, 0.54, '#c98a1c')
        })
        for (const [x, z, c] of [[-4.7, 2.8, C.sky], [4.6, 1.6, C.coral], [4.8, 3.2, C.gold]]) {
          m.disc(x, 0.3, z, 0.6, 0.9, C.steel, 'plain', { cell: 0.2 })
          m.disc(x, 1.2, z, 0.75, 0.3, c, 'plain', { cell: 0.2 })
        }
        return {
          lamps: [[0, 6, 1.6, '#8fb4ff'], [0, 9.4, 2.6, '#ffcf6b']],
          moves: (t) => {
            const x = Math.sin(t * 1.1) * 0.75,
              shot = (t * 1.6) % 1
            return [
              [2, { turn: turn(Z, -Math.sin(t * 2.2) * 0.35), pivot: [-1.5, 3.8, 2.3] }],
              [3, { move: [x, -0.12 * Math.round((t * 0.7) % 3), 0] }],
              [4, { move: [Math.sin(t * 2.2) * 1.7, 0, 0] }],
              [5, { move: [Math.sin((t - shot * 0.6) * 2.2) * 1.7, shot * 1.7, 0], size: shot < 0.95 ? 1 : 0.001, pivot: [0, 5.3, -0.2] }],
              [6, { turn: turn(Y, t * 1.9), move: bob(t, 1.7, 0.16), pivot: [0, 12, -0.3] }],
            ]
          },
        }
      },
    },
    {
      id: 'boombox',
      words: /music|beat|song|audio|sound|podcast|radio|band|playlist|piano|guitar|voice/,
      what: 'a boombox',
      lines: ['Turn it up. The tests cannot hear us.', 'Who put a cowbell in the build?', 'Drop the base. No wait, the database!', 'It compiles in 4/4.'],
      draw(m) {
        for (let i = 0; i < 11; i++) for (let k = 0; k < 10; k++) {
          const edge = i === 0 || i === 10
          m.box(-4.5 + k, 0.7 + i * 0.5, -0.4, 0.985, 0.49, edge ? 2.6 : 3, edge ? '#3a4a86' : (k + i) & 1 ? '#4b5fa8' : '#5268b6')
        }
        for (const a of [-3, 3]) for (const b of [-1, 0.4]) m.box(a, 0.3, b, 1, 0.42, 0.7, C.ink)
        m.box(0, 6.2, -0.4, 9, 0.24, 2.2, C.sky)
        for (const a of [-1, 1]) m.box(a * 3.6, 6.4, -0.4, 0.5, 1.6, 0.7, C.grey, 'plain', { shine: 0.9 })
        m.box(0, 7.7, -0.4, 7.7, 0.5, 0.8, C.ink)
        m.box(3.9, 6.4, -1.4, 0.1, 5.2, 0.1, C.grey, 'plain', { turn: turn(Z, -0.32), shine: 1 })
        for (const [a, g] of [[-1, 2], [1, 3]]) {
          dial(m, a * 3.05, 3.2, 1.14, 2.05, 0.2, C.ink)
          m.at({ x: a * 3.05, y: 3.2, z: 1.3, group: g }, () => {
            dial(m, 0, 0, 0, 1.8, 0.16, '#8a93b4', 'plain', { shine: 0.8 })
            dial(m, 0, 0, 0.1, 1.5, 0.16, '#262b4d')
            dial(m, 0, 0, 0.22, 0.95, 0.16, '#39406c')
            dial(m, 0, 0, 0.34, 0.52, 0.22, a < 0 ? C.coral : C.lime, 'plain', { glow: 0.2, cell: 0.11 })
          })
        }
        m.box(0, 3.9, 1.14, 1.9, 1.5, 0.16, C.ink)
        m.box(0, 4.1, 1.22, 1.6, 1.1, 0.1, '#ffe7b8')
        for (const [a, g] of [[-0.42, 4], [0.42, 5]])
          m.at({ x: a, y: 4.65, z: 1.3, group: g }, () => {
            dial(m, 0, 0, 0, 0.3, 0.1, C.white, 'plain', { cell: 0.11 })
            m.box(0, -0.28, 0.05, 0.1, 0.56, 0.08, C.ink)
          })
        // Bars that follow the beat.
        for (let i = 0; i < 6; i++)
          m.at({ x: -0.75 + i * 0.3, y: 1.35, z: 1.16, group: 6 + i }, () => {
            for (let k = 0; k < 7; k++) m.box(0, k * 0.24, 0, 0.22, 0.2, 0.14, k > 5 ? C.coral : k > 3 ? C.gold : C.lime, 'flat', { glow: 0.55 })
          })
        for (let i = 0; i < 5; i++) m.box(-0.9 + i * 0.45, 5.6, 1.16, 0.34, 0.24, 0.2, i === 3 ? C.coral : C.cream)
        // Notes that fly away.
        for (const [i, c] of [C.pink, C.gold, C.mint].entries())
          m.at({ x: -3 + i * 3, y: 8, z: 0.4, group: 12 + i }, () => sprite(m, ['..####', '..#..#', '..#..#', '###.##', '###.##'], { '#': c }, { size: 0.26, deep: 0.26, glow: 0.3 }))
        for (const [x, z, w] of [[-4.9, 3, 1.1], [4.9, 3.2, 0.9]]) {
          m.box(x, 0.3, z, w, 1.7, w, C.ink)
          m.box(x, 0.5, z + w / 2, w * 0.7, 0.6, 0.1, C.steel)
          m.box(x, 1.25, z + w / 2, w * 0.4, 0.4, 0.1, C.steel)
        }
        return {
          lamps: [[0, 3, 3, '#a8ffcf'], [-3, 3.4, 3, '#ffb08a']],
          moves: (t) => {
            const beat = (n, at = 0) => Math.max(0, 1 - ((t * n + at) % 1) * 2.6)
            return [
              [2, { size: 1 + beat(2) * 0.09, pivot: [-3.05, 3.2, 1.3] }],
              [3, { size: 1 + beat(2, 0.5) * 0.09, pivot: [3.05, 3.2, 1.3] }],
              [4, { turn: turn(Z, -t * 2), pivot: [-0.42, 4.65, 1.3] }],
              [5, { turn: turn(Z, -t * 2), pivot: [0.42, 4.65, 1.3] }],
              ...[0, 1, 2, 3, 4, 5].map((i) => {
                const h = 0.32 + 0.68 * Math.abs(Math.sin(t * (4.1 + i * 0.9) + i * 2.1)) * (0.6 + 0.4 * beat(2))
                return [6 + i, { size: h, pivot: [-0.75 + i * 0.3, 1.35, 1.16] }]
              }),
              ...[0, 1, 2].map((i) => {
                const k = (t * 0.32 + i / 3) % 1
                return [12 + i, { move: [Math.sin(k * 9 + i) * 0.7, k * 5, 0], size: Math.sin(k * PI) * 1.1 + 0.001, turn: turn(Z, Math.sin(k * 7) * 0.3), pivot: [-3 + i * 3, 8, 0.4] }]
              }),
            ]
          },
        }
      },
    },
    {
      id: 'globe',
      words: /trip|travel|map|hotel|flight|tour|route|vacation|holiday|journey|city|world|plan(ner|ning)?\b/,
      what: 'a globe',
      lines: ['Who packed node_modules?', 'I put the ocean where the TODO was.', 'Left at the island. Always left.', 'It is round. I checked twice.'],
      draw(m) {
        m.disc(0, 0.3, 0, 3.2, 0.4, C.beam, 'planks')
        m.disc(0, 0.7, 0, 2.5, 0.35, C.wood, 'planks')
        m.box(0, 1, 0, 0.7, 1.6, 0.7, C.gold, 'plain', { shine: 1 })
        const y = 6.1,
          R = 3.5,
          tilt = turn(Z, -0.32)
        // A half ring that holds it.
        for (let i = 0; i < 26; i++) {
          const a = -PI / 2 - 0.3 + (i / 25) * PI * 1.02
          m.box(Math.cos(a - PI) * (R + 0.55), y + Math.sin(a - PI) * (R + 0.55) - 0.26, 0, 0.5, 0.52, 0.5, i & 1 ? C.gold : '#e0a632', 'plain', { turn: turn(Z, a), shine: 1 })
        }
        const n = random(17),
          lands = Array.from({ length: 13 }, () => [n() * TAU, (n() - 0.45) * 2.1, 0.32 + n() * 0.42])
        const near = (a, b, c) => {
          const lon = Math.atan2(c, a),
            lat = Math.asin(clamp(b / Math.hypot(a, b, c), -1, 1))
          if (Math.abs(lat) > 1.22) return '#f4fbff'
          let best = 9
          for (const [o, l, s] of lands) {
            const d = Math.abs(((lon - o + PI * 3) % TAU) - PI) * Math.cos(lat)
            best = Math.min(best, Math.hypot(d, lat - l) / s)
          }
          return best < 0.55 ? '#6fbf4f' : best < 0.85 ? '#9bd65a' : best < 1 ? '#f2d98c' : best < 1.25 ? '#4aa8ee' : '#2f86da'
        }
        m.at({ y, group: 2 }, () =>
          m.ball(0, 0, 0, R, C.blue, 'plain', {
            cell: 0.3,
            paint: (a, b, c) => (a * a + b * b + c * c < (R - 0.95) ** 2 ? null : near(a, b, c)),
          }),
        )
        // A small plane that goes around it.
        m.at({ y, group: 3 }, () => {
          m.at({ x: 0, z: 5.1 }, () => {
            m.box(0, 0, 0, 1.5, 0.36, 0.36, C.white)
            m.box(0.1, 0.1, 0, 0.42, 0.1, 1.7, C.coral)
            m.box(-0.66, 0.1, 0, 0.24, 0.1, 0.7, C.coral)
            m.box(-0.66, 0.2, 0, 0.26, 0.42, 0.1, C.coral)
            m.box(0.55, 0.16, 0, 0.26, 0.16, 0.38, C.sky)
            for (let i = 0; i < 5; i++) m.box(-1.4 - i * 0.62, 0.1, 0.02 + i * i * 0.045, 0.3, 0.12, 0.12, C.white, 'flat', { glow: 0.12 })
          })
        })
        // Suitcases, a signpost and a palm.
        for (const [x, z, w, h, c, a] of [[-4.2, 2.6, 1.5, 1.1, C.coral, 0.2], [-4.1, 2.7, 1.2, 0.8, C.sky, -0.25], [-4.9, 1.2, 1, 1.4, C.gold, 0.1]]) {
          const b = x === -4.1 ? 1.4 : 0.3
          m.at({ x, z, y: b, angle: a }, () => {
            m.box(0, 0, 0, w, h, 0.7, c)
            for (const s of [-0.3, 0.3]) m.box(s * w, 0, 0, 0.14, h + 0.02, 0.74, C.beam)
            m.box(0, h, 0, 0.5, 0.16, 0.14, C.ink)
          })
        }
        m.box(4.5, 0.3, 2.9, 0.24, 3.4, 0.24, C.beam)
        for (const [i, c] of [C.lime, C.coral, C.sky].entries()) {
          const s = i & 1 ? -1 : 1
          m.box(4.5 + s * 0.55, 3.1 - i * 0.6, 3.05, 1.5, 0.42, 0.14, c)
          m.box(4.5 + s * 1.4, 3.19 - i * 0.6, 3.05, 0.26, 0.24, 0.14, c)
        }
        for (let i = 0; i < 7; i++) m.box(4.7 - i * 0.06, 0.3 + i * 0.5, -2.8, 0.5, 0.52, 0.5, i & 1 ? '#a8693a' : '#bb7a45')
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU
          for (let k = 0; k < 3; k++) m.box(4.3 + Math.cos(a) * (0.5 + k * 0.6), 3.9 - k * k * 0.16, -2.8 + Math.sin(a) * (0.5 + k * 0.6), 0.66, 0.2, 0.42, k & 1 ? '#58b34e' : '#3f9a48', 'leaves', { turn: turn(Y, -a), wind: 0.3 })
        }
        return {
          lamps: [[0, 3, 4.2]],
          moves: (t) => [
            [2, { turn: spin(tilt, turn(Y, t * 0.42)), pivot: [0, y, 0] }],
            [3, { turn: spin(turn(Z, 0.36), turn(Y, t * 0.95)), pivot: [0, y, 0] }],
          ],
        }
      },
    },
    {
      id: 'shop',
      words: /shop|store|cart|order|market(?!ing)|sell|product|commerce|checkout|fashion|gift|deliver/,
      what: 'a shop',
      lines: ['Added to cart. Then to CLAUDE.md.', 'Free returns. Also free exceptions.', 'Buy one function, get one test.', 'The checkout works. I bought eleven bricks.'],
      draw(m) {
        bricks(m, 0, 0.3, -1.1, 9, 2.9, 5.6, ['#fdf0d8', '#f6e2c1', '#ffffff'])
        for (const a of [-1, 1]) {
          window_(m, a * 2.75, 0.8, 1.74, 2.7, 1.9)
          for (const [i, c] of [C.coral, C.gold, C.sky].entries()) m.box(a * 2.75 - 0.8 + i * 0.8, 0.85, 1.92, 0.46, 0.6 + (i % 2) * 0.4, 0.3, c)
          window_(m, a * 4.5, 1, -1.2, 2, 1.4, a)
        }
        m.box(0, 0.3, 1.8, 1.9, 2.5, 0.2, C.navy)
        for (const a of [-0.44, 0.44]) m.box(a, 0.4, 1.9, 0.78, 2.1, 0.12, '#bfe9ff', 'flat', { night: 0.6, glow: 0.12 })
        awning(m, 3.05, 2.1, 9.3, C.teal, 1.5)
        m.box(0, 3.2, -1.1, 9.4, 0.3, 6, C.white)
        bricks(m, 0, 3.5, -1.4, 7.6, 2, 4.8, ['#8fdcc9', '#7fd0bd', '#a2e7d6'])
        for (let i = 0; i < 4; i++) window_(m, -2.7 + i * 1.8, 4, 1.02, 1.1, 1.1)
        m.box(0, 5.5, -1.4, 8, 0.32, 5.2, C.white)
        // A bag as big as the shop.
        m.at({ y: 5.8, z: -1.2, group: 2 }, () => {
          const tones = [C.lime, '#b9e84c', '#d9ff7c']
          for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) m.box(-1.5 + k, i * 0.5, 0, 0.985, 0.49, 2.2, tones[(i + k) % 3])
          m.box(0, 4, 0, 4.1, 0.16, 2.3, '#8fbf34')
          for (const z of [-0.8, 0.8])
            for (let i = 0; i < 9; i++) {
              const a = (i / 8) * PI
              m.box(Math.cos(a) * 1.05, 4.1 + Math.sin(a) * 1.35, z, 0.26, 0.3, 0.2, C.ink)
            }
          // The face of Bit.
          for (const [x, y] of [[-0.95, 2.6], [-0.7, 2.35], [-0.45, 2.1], [-0.7, 1.85], [-0.95, 1.6]]) m.box(x, y, 1.12, 0.3, 0.3, 0.12, C.ink)
          m.box(0.62, 1.55, 1.12, 0.95, 0.3, 0.12, C.ink)
        })
        // A belt with parcels in front of the shop.
        m.box(0, 0.3, 3.35, 9.6, 0.55, 0.95, C.steel)
        m.box(0, 0.85, 3.35, 9.8, 0.1, 0.8, C.ink)
        for (let i = 0; i < 9; i++) m.box(-4.4 + i * 1.1, 0.42, 3.85, 0.3, 0.3, 0.08, C.gold)
        for (let i = 0; i < 4; i++)
          m.at({ y: 0.95, z: 3.35, group: 3 + i }, () => {
            m.box(0, 0, 0, 0.8, 0.66, 0.7, '#d9a05e')
            m.box(0, 0, 0, 0.18, 0.68, 0.72, [C.coral, C.sky, C.lime, C.pink][i])
          })
        return {
          lamps: [[-2.8, 1.8, 2.7], [2.8, 1.8, 2.7], [0, 5, 2]],
          moves: (t) => [
            [2, { turn: turn(Y, Math.sin(t * 0.8) * 0.4), move: bob(t, 1.9, 0.12), pivot: [0, 5.8, -1.2] }],
            ...[0, 1, 2, 3].map((i) => {
              const k = (t * 0.13 + i / 4) % 1
              return [3 + i, { move: [-5 + k * 10, 0, 0], size: smooth(0, 0.05, k) * smooth(1, 0.95, k) + 0.001, pivot: [0, 0.95, 3.35] }]
            }),
          ],
        }
      },
    },
    {
      id: 'portal',
      words: /portal|gate|login|auth|access|client|account|member|admin/,
      what: 'a portal',
      lines: ['Do not walk in. It is still staging.', 'I put my hand in and got a 302.', 'Password? The rule says: never in the repo.', 'It opens. It even closes.'],
      draw(m) {
        ;[4.9, 4.2, 3.5].forEach((R, i) => m.disc(0, 0.3 + i * 0.34, 0, R, 0.34, ['#8d86a8', '#a29bbd', '#b8b1d0'][i], 'stone'))
        const y = 5.9,
          R = 3.75
        ring(m, 0, y, 0, R, 30, [1.05, 0.84, 1.5], (i) => (i % 5 === 2 ? '#7be3ff' : i & 1 ? '#77709a' : '#8b84ad'), { look: 'stone' })
        ring(m, 0, y, 0.72, R, 6, [0.5, 0.5, 0.24], '#7be3ff', { from: 0.26, to: TAU + 0.26, glow: 0.7, look: 'flat' })
        ring(m, 0, y, 0, R + 0.66, 15, [0.4, 0.5, 0.8], '#5d567d', { look: 'stone' })
        ;[3.05, 2.45, 1.85, 1.25, 0.6].forEach((q, i) =>
          m.at({ y, group: 2 + i }, () =>
            ring(m, 0, 0, 0, q, Math.round(q * 9), [0.62, 0.56, 0.12], (k) => [C.violet, '#7a8bff', '#5fc6ff', '#7ff0e0', C.white][(i + (k % 3 === 0 ? 1 : 0)) % 5], {
              glow: 0.2 + i * 0.05,
              look: 'flat',
            }),
          ),
        )
        for (const a of [-1, 1]) {
          bricks(m, a * 4.7, 0.3, -2.2, 1.1, 3.6, 1.1, ['#8d86a8', '#a29bbd'], { long: 0.6, look: 'stone' })
          m.box(a * 4.7, 3.9, -2.2, 1.4, 0.24, 1.4, '#b8b1d0')
          m.box(a * 4.7, 4.3, -2.2, 0.7, 0.7, 0.7, '#7be3ff', 'flat', { glow: 0.8, group: 7 })
        }
        m.at({ y, group: 8 }, () => {
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * TAU
            m.box(Math.cos(a) * 5.3, Math.sin(a * 2) * 0.9, Math.sin(a) * 2.9, 0.42, 0.42, 0.42, i & 1 ? C.pink : '#7be3ff', 'flat', { glow: 0.5 })
          }
        })
        for (let i = 0; i < 3; i++) m.box(0, 0.3 + i * 0.34, 4 - i * 0.55, 2.4, 0.34, 0.6, '#c9c2df', 'stone')
        return {
          lamps: [[0, 5.6, 2.4, '#9a8bff'], [0, 5.6, -2.4, '#6fd4ff'], [0, 2.6, 3.4, '#8aa8ff']],
          moves: (t) => [
            ...[0, 1, 2, 3, 4].map((i) => [2 + i, { turn: turn(Z, t * (0.35 + i * 0.3) * (i & 1 ? -1 : 1)), move: [0, 0, Math.sin(t * 1.4 + i) * 0.16], pivot: [0, y, 0] }]),
            [7, { move: bob(t, 2, 0.18), turn: turn(Y, 0) }],
            [8, { turn: turn(Y, t * 0.6), pivot: [0, y, 0] }],
          ],
        }
      },
    },
    {
      id: 'megaphone',
      words: /market|landing|campaign|blog|news|social|brand|promo|launch|event|site|web|page|portfolio/,
      what: 'a megaphone',
      lines: ['One message. Said very loudly.', 'HELLO? Is this thing on?', 'Delete half of it. Then half again.', 'The headline fits. On my island.'],
      draw(m) {
        scaffold(m, 0, 0.3, -0.6, 3.6, 4.6)
        m.box(0, 4.8, -0.6, 4.6, 0.3, 4.6, C.plank, 'planks')
        m.box(0, 5.1, -0.6, 1.1, 0.9, 1.1, C.steel)
        m.at({ y: 6.9, z: -0.6, group: 2 }, () => {
          const up = turn(X, -0.2)
          for (let i = 0; i < 11; i++) {
            const s = 1 + i * 0.36,
              z = -2.6 + i * 0.55,
              c = i === 10 ? '#ffe9d2' : i & 2 ? '#ffe3c0' : C.coral
            const yy = (z * 0.2)
            m.box(0, yy - s / 2, z, s * 0.74, s, 0.56, c, 'plain', { turn: up })
            m.box(0, yy - s * 0.37, z, s, s * 0.74, 0.56, c, 'plain', { turn: up })
          }
          for (const [a, b] of [[3.4, 2.4], [2.4, 3.4]]) m.box(0, 0.64 - b / 2, 3.16, a, b, 0.12, '#8c3038', 'flat', { turn: up })
          m.box(0, 0.64 - 0.55, 3.24, 1.1, 1.1, 0.14, '#5e1f2a', 'flat', { turn: up })
          m.box(0, -1.05, -3.1, 1.3, 1.1, 0.7, C.navy)
          m.box(0, -2.2, -1.4, 0.5, 1.6, 0.7, C.navy)
        })
        for (let k = 0; k < 3; k++)
          m.at({ y: 7.7, z: 3, group: 3 + k }, () =>
            ring(m, 0, 0, 0, 1.7, 13, [0.26, 0.5, 0.26], [C.lime, C.gold, C.mint][k], { from: -0.95, to: 0.95, glow: 0.2, look: 'flat' }),
          )
        for (let k = 0; k < 3; k++)
          m.at({ y: 7.7, z: 3, group: 6 + k }, () =>
            ring(m, 0, 0, 0, 1.7, 13, [0.26, 0.5, 0.26], [C.lime, C.gold, C.mint][k], { from: PI - 0.95, to: PI + 0.95, glow: 0.2, look: 'flat' }),
          )
        // Two posters and a string of flags.
        for (const [a, c] of [[-1, C.sky], [1, C.violet]]) {
          for (const x of [-1, 1]) m.box(a * 4.1 + x, 0.3, 1.6, 0.18, 1, 0.18, C.beam)
          m.box(a * 4.1, 1.2, 1.6, 2.5, 3.1, 0.24, C.cream)
          m.box(a * 4.1, 2.6, 1.76, 2.1, 1.4, 0.1, c)
          m.box(a * 4.1 - 0.4, 2.8, 1.84, 0.6, 0.6, 0.1, C.gold, 'flat', { glow: 0.2 })
          m.box(a * 4.1, 2.1, 1.76, 2.1, 0.2, 0.08, C.ink)
          m.box(a * 4.1 - 0.3, 1.75, 1.76, 1.5, 0.16, 0.08, C.grey)
          m.box(a * 4.1 - 0.5, 1.42, 1.76, 1.1, 0.24, 0.08, C.coral)
        }
        for (let i = 0; i < 17; i++) {
          const u = i / 16
          m.box(-5.4 + u * 10.8, 5.6 - Math.sin(u * PI) * 1.5 + 0.12, 3.3, 0.7, 0.07, 0.07, C.ink)
          m.box(-5.4 + u * 10.8, 5.2 - Math.sin(u * PI) * 1.5, 3.3, 0.36, 0.46, 0.08, [C.coral, C.gold, C.mint, C.sky, C.pink][i % 5], 'plain', { wind: 0.5 })
        }
        for (const a of [-5.4, 5.4]) m.box(a, 0.3, 3.3, 0.2, 5.6, 0.2, C.beam)
        return {
          lamps: [[-4.1, 3, 2.8], [4.1, 3, 2.8]],
          moves: (t) => {
            const a = Math.sin(t * 0.7) * 0.34,
              y = turn(Y, a),
              out = []
            for (let k = 0; k < 6; k++) {
              const u = (t * 0.7 + (k % 3) / 3) % 1
              out.push([3 + k, { turn: y, move: [Math.sin(a) * (2 + u * 5), u * 0.8, Math.cos(a) * (2 + u * 5) - 3.4], size: (0.7 + u * 1) * smooth(1, 0.75, u) * smooth(0, 0.1, u) + 0.001, pivot: [0, 7.7, 3] }])
            }
            return [[2, { turn: y, move: bob(t, 9, 0.03), pivot: [0, 6.9, -0.6] }], ...out]
          },
        }
      },
    },
    {
      id: 'studio',
      words: /design|draw|logo|art|photo|film|video|image|icon|color|style|paint|studio|animation/,
      what: 'a studio',
      lines: ['Two pixels to the left. No, my left.', 'It is not pink. It is error-red, but happy.', 'I drew the edge cases, too.', 'Make the logo bigger? Look behind you.'],
      draw(m) {
        // A palette with fresh paint.
        for (const [x, z, R] of [[-0.6, 0.2, 4.1], [1.8, 0.6, 3.3]]) m.disc(x, 0.3, z, R, 0.55, C.plank, 'planks')
        m.disc(2.6, 0.84, 2, 0.7, 0.04, '#8a5a38', 'flat')
        ;[C.coral, C.gold, C.lime, C.mint, C.sky, C.violet, C.pink].forEach((c, i) => {
          const a = 2.2 + i * 0.62
          m.ball(-0.4 + Math.cos(a) * 2.9, 0.95, 0.1 - Math.sin(a) * 2.5, 0.78, c, 'plain', { cell: 0.2, squash: 0.55, shine: 1 })
        })
        // A pencil as high as a house, which draws.
        m.at({ x: 0.7, y: 0.9, z: 0.6, group: 2 }, () => {
          const t = spin(turn(Z, -0.3), turn(X, -0.12)),
            put = (h, s, hex, more) => {
              const v = Fl.math.rotate(t, [0, h, 0])
              m.box(v[0], v[1] - 0.26, v[2], s, 0.54, s, hex, 'plain', { turn: t, ...more })
              m.box(v[0], v[1] - 0.26, v[2], s * 1.18, 0.54, s * 0.7, hex, 'plain', { turn: t, ...more })
            }
          put(0.2, 0.24, C.ink)
          put(0.62, 0.46, C.ink)
          for (let i = 0; i < 3; i++) put(1.1 + i * 0.52, 0.72 + i * 0.26, i & 1 ? '#f1cd96' : '#f8dcae')
          for (let i = 0; i < 13; i++) put(2.68 + i * 0.52, 1.42, i % 4 === 3 ? '#f0a92c' : i & 1 ? C.gold : '#ffd569')
          put(9.46, 1.5, C.grey, { shine: 1 })
          put(9.98, 1.5, '#c3cadb', { shine: 1 })
          put(10.5, 1.42, C.pink)
          put(11, 1.3, '#ff9ec6')
        })
        // What it has drawn so far.
        for (let i = 0; i < 26; i++) {
          const u = i / 25
          m.box(-3.6 + u * 4.3, 0.86, 1.4 + Math.sin(u * 9) * 0.7, 0.24, 0.06, 0.24, C.ink, 'flat')
        }
        // A fan of colors and a ruler.
        for (let i = 0; i < 6; i++) {
          const a = -0.62 + i * 0.2,
            t = turn(Z, -a)
          m.box(-3.9 + Math.sin(a) * 2.4, 0.5 + Math.cos(a) * 2.4 - 1.7, -3.2 + i * 0.1, 1.05, 3.6, 0.12, C.white, 'plain', { turn: t })
          m.box(-3.9 + Math.sin(a) * 2.9, 0.5 + Math.cos(a) * 2.9 - 1.1, -3.12 + i * 0.1, 0.86, 2.3, 0.12, [C.coral, C.gold, C.lime, C.mint, C.sky, C.violet][i], 'plain', { turn: t })
        }
        m.box(4.3, 0.3, -3, 1.3, 8.4, 0.3, '#ffe9b5')
        for (let i = 0; i < 20; i++) m.box(3.84 + (i % 5 ? 0.1 : 0.22), 0.6 + i * 0.4, -2.82, i % 5 ? 0.3 : 0.56, 0.07, 0.08, C.ink)
        return {
          lamps: [[-3, 3.4, 2]],
          moves: (t) => [[2, { move: [Math.sin(t * 1.7) * 0.5, Math.abs(Math.sin(t * 3.4)) * 0.12, Math.cos(t * 1.7) * 0.3], turn: turn(Z, Math.sin(t * 1.7) * 0.04), pivot: [0.7, 0.9, 0.6] }]],
        }
      },
    },
    {
      id: 'clock',
      words: /book|calendar|time|schedule|appointment|clock|remind|todo|task|habit|shift|dentist|doctor/,
      what: 'a clock tower',
      lines: ['Off by one hour. It is always one hour.', 'Time zones are a rumor.', 'Tick. Tock. Ship.', 'Friday, 16:55. Let us deploy.'],
      draw(m) {
        bricks(m, 0, 0.3, -0.4, 4.6, 4.4, 4.6, ['#e8b27a', '#dda066', '#f0c08e'], { look: 'stone' })
        for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = 0; i < 6; i++) m.box(a * 2.4, 0.3 + i * 0.74, -0.4 + b * 2.4, 0.62, 0.72, 0.62, i & 1 ? C.cream : '#f3dcb2')
        m.box(0, 0.3, 1.96, 1.5, 2.3, 0.2, C.beam)
        m.box(0, 0.3, 2.06, 1.2, 2, 0.14, C.teal, 'planks')
        window_(m, 0, 3, 1.96, 0.9, 1.1)
        m.box(0, 4.7, -0.4, 5.8, 0.4, 5.8, C.cream)
        for (let i = 0; i < 9; i++) m.box(0, 5.1 + i * 0.44, -0.4, 5, 0.44, 5, i & 1 ? '#dda066' : '#e8b27a')
        m.box(0, 9.06, -0.4, 5.8, 0.36, 5.8, C.cream)
        const y = 7.1
        const face = () => {
          dial(m, 0, y, 2.56, 1.95, 0.2, C.ink)
          dial(m, 0, y, 2.66, 1.68, 0.16, '#fff8e3', 'flat', { night: 0.68 })
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU
            m.box(Math.sin(a) * 1.36, y + Math.cos(a) * 1.36 - (i % 3 ? 0.08 : 0.14), 2.76, i % 3 ? 0.14 : 0.2, i % 3 ? 0.16 : 0.28, 0.08, C.ink)
          }
        }
        m.at({ z: -0.4 }, face)
        m.at({ z: -0.4, angle: -PI / 2 }, face)
        m.at({ z: -0.4, angle: PI / 2 }, face)
        const hand = (g, l, w, hex, z) => m.at({ y, group: g }, () => m.box(0, -0.2, 2.42 + z, w, l, 0.1, hex))
        hand(2, 1.05, 0.22, C.ink, 0)
        hand(3, 1.5, 0.15, C.red, 0.1)
        m.box(0, y - 0.16, 2.56, 0.32, 0.32, 0.2, C.gold, 'plain', { shine: 1 })
        for (let i = 0; i < 9; i++) m.box(0, 9.4 + i * 0.46, -0.4, 5.4 - i * 0.6, 0.48, 5.4 - i * 0.6, i & 1 ? '#1f6f74' : C.teal, 'tiles')
        m.box(0, 13.5, -0.4, 0.2, 1.3, 0.2, C.gold, 'plain', { shine: 1 })
        m.box(0, 14.5, -0.4, 0.5, 0.5, 0.5, C.gold, 'plain', { shine: 1, glow: 0.3 })
        // A calendar as big as a wall. Friday is marked.
        for (const a of [-1, 1]) m.box(-4.2 + a * 1.3, 0.3, 1.4, 0.2, 1, 0.2, C.beam)
        m.box(-4.2, 1, 1.4, 3, 3.6, 0.24, C.white)
        m.box(-4.2, 3.9, 1.5, 3, 0.7, 0.24, C.coral)
        for (let i = 0; i < 20; i++) m.box(-5.3 + (i % 5) * 0.55, 3.3 - ((i / 5) | 0) * 0.6, 1.56, 0.4, 0.42, 0.08, i === 14 ? C.lime : i % 5 > 3 ? '#ffd7cc' : '#dfe5f2', 'flat', { glow: i === 14 ? 0.4 : 0 })
        bricks(m, 4.3, 0.3, -0.6, 2.4, 2, 3, ['#e8b27a', '#f0c08e'], { look: 'stone' })
        for (let i = 0; i < 4; i++) m.box(4.3, 2.3 + i * 0.36, -0.6, 2.9 - i * 0.66, 0.38, 3.5, i & 1 ? '#1f6f74' : C.teal, 'tiles')
        window_(m, 4.3, 0.9, 0.94, 1.1, 1)
        return {
          lamps: [[0, 7, 3.6, '#ffe7b8'], [0, 2, 3]],
          moves: (t) => [
            [2, { turn: turn(Z, -t * 0.13), pivot: [0, y, 0] }],
            [3, { turn: turn(Z, -t * 1.56), pivot: [0, y, 0] }],
          ],
        }
      },
    },
    {
      id: 'phone',
      words: /mobile|app\b|ios|android|phone|chat|messag|dating|social/,
      what: 'a phone',
      lines: ['Battery at 3 %. The island, I mean.', 'Swipe left on tabs, right on spaces.', 'It works in landscape. Do not turn the island.', 'Push notification: pushed.'],
      draw(m) {
        for (let i = 0; i < 3; i++) m.box(0, 0.3 + i * 0.3, -0.6, 7.4 - i * 0.7, 0.3, 3.4 - i * 0.5, i & 1 ? C.grey : '#b4bace')
        m.at({ y: 1.2, z: -0.7, group: 2 }, () => {
          for (let i = 0; i < 22; i++) m.box(0, i * 0.5, 0, i === 0 || i === 21 ? 5.1 : 5.9, 0.5, 0.86, i & 1 ? '#343a5c' : '#3a4166')
          m.box(0, 0.42, 0.42, 5.2, 10.2, 0.12, '#10183a', 'flat')
          for (let i = 0; i < 10; i++) m.box(0, 0.5 + i * 1, 0.49, 5, 1, 0.06, Fl.math.blend('#2a3a86', '#7a4fc0', i / 9), 'flat', { glow: 0.24 })
          m.box(0, 10.1, 0.52, 1.5, 0.3, 0.1, C.ink)
          m.box(-1.9, 10.12, 0.54, 0.6, 0.22, 0.08, C.white, 'flat', { glow: 0.4 })
          m.box(1.95, 10.12, 0.54, 0.5, 0.22, 0.08, C.lime, 'flat', { glow: 0.5 })
          m.box(0, 0.62, 0.56, 1.8, 0.14, 0.08, C.white, 'flat', { glow: 0.4 })
          dial(m, -1.6, 8.9, 0.56, 0.6, 0.1, C.gold, 'flat', { glow: 0.3 })
          m.box(0.5, 9, 0.56, 2.2, 0.3, 0.1, C.white, 'flat', { glow: 0.3 })
          m.box(0.1, 8.55, 0.56, 1.4, 0.2, 0.1, '#b9c4f0', 'flat', { glow: 0.2 })
          m.box(0, 1.2, 0.62, 3.8, 0.9, 0.16, C.lime, 'flat', { glow: 0.4 })
          Fl.letters.write(m, 'OK', { y: 1.4, z: 0.74, size: 0.075, deep: 0.08, color: C.ink })
        })
        // Cards that move over the screen, and a like that jumps out of it.
        for (const [i, c] of [C.coral, C.sky, C.mint].entries())
          m.at({ y: 1.2, z: -0.7, group: 3 + i }, () => {
            m.box(0, 0, 0.6, 4.4, 1.6, 0.14, C.white, 'flat', { glow: 0.12 })
            m.box(-1.5, 0.3, 0.7, 1, 1, 0.1, c, 'flat', { glow: 0.25 })
            m.box(0.7, 1, 0.7, 2.2, 0.22, 0.08, C.navy)
            m.box(0.4, 0.55, 0.7, 1.6, 0.18, 0.08, C.grey)
          })
        const heart = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
        m.at({ x: 4.6, y: 6.6, z: 0.6, group: 6 }, () => {
          m.box(0, 0, 0, 2.6, 2.1, 0.7, C.white)
          m.box(0, 0.25, 0, 3, 1.6, 0.6, C.white)
          m.box(-1.2, -0.4, 0, 0.5, 0.5, 0.5, C.white)
          sprite(m, heart, { '#': C.red }, { y: 0.4, z: 0.42, size: 0.21, deep: 0.16, glow: 0.3 })
        })
        m.at({ x: -4.5, y: 8.2, z: 0.6, group: 7 }, () => {
          m.box(0, 0, 0, 2.4, 1.4, 0.6, C.lime)
          m.box(0, 0.2, 0, 2.8, 1, 0.5, C.lime)
          m.box(1.1, -0.36, 0, 0.44, 0.44, 0.44, C.lime)
          for (const x of [-0.6, 0, 0.6]) m.box(x, 0.55, 0.34, 0.3, 0.3, 0.12, C.ink)
        })
        for (const [x, z] of [[-4.4, 2.4], [4.4, 2.2]]) {
          m.box(x, 0.3, z, 1.3, 1.3, 1.3, x < 0 ? C.coral : C.sky)
          m.box(x, 0.62, z + 0.68, 0.66, 0.66, 0.1, C.white, 'flat', { glow: 0.2 })
        }
        return {
          lamps: [[0, 6, 2.4, '#9fb0ff'], [0, 2.4, 2.6, '#cdff7a']],
          moves: (t) => {
            const back = turn(X, -0.1),
              pivot = [0, 1.2, -0.7]
            return [
              [2, { turn: back, pivot }],
              ...[0, 1, 2].map((i) => {
                const u = (t * 0.11 + i / 3) % 1,
                  h = 2.4 + u * 5.6
                return [3 + i, { turn: back, move: Fl.math.rotate(back, [0, h, 0]), size: smooth(0, 0.08, u) * smooth(1, 0.92, u) + 0.001, pivot }]
              }),
              [6, { move: bob(t, 1.7, 0.24), size: 1 + Math.max(0, Math.sin(t * 5)) * 0.04, pivot: [4.6, 6.6, 0.6] }],
              [7, { move: bob(t, 1.4, 0.24, 2), pivot: [-4.5, 8.2, 0.6] }],
            ]
          },
        }
      },
    },
    {
      id: 'robot',
      words: /\bbot|robot|assistant|agent|support|help|\bai\b|automat|answer/,
      what: 'a giant Bit',
      lines: ['It is me. But bigger.', 'I asked it for help. It asked for context.', 'Do I get royalties for that face?', 'The cursor blinks. It is alive!'],
      draw(m) {
        const rows = ['......####......', '......###.......', '.....#####......', '...##########...', '..############..', '..############..', '.##############.', '.##############.', '.##############.', '.##############.', '.##############.', '..############..', '...##########...', '.....##..##.....', '.....##..##.....']
        const s = 0.6,
          deep = [0.9, 1.7, 2.3, 2.7, 2.9, 3, 3]
        const tones = ['#c9f55c', '#bdea52', '#d6ff74']
        rows.forEach((row, j) => {
          const y = 1.1 + (rows.length - 1 - j) * s,
            from = row.indexOf('#'),
            to = row.lastIndexOf('#')
          for (let i = from; i <= to; i++) {
            if (row[i] !== '#') continue
            const e = Math.min(i - from, to - i),
              v = j > 12 ? 0.9 : Math.min(deep[Math.min(6, e)], deep[Math.min(6, j < 3 ? 1 : j - 1)], deep[Math.min(6, 13 - j)])
            m.box((i - 7.5) * s, y, -0.4, s * 0.985, s * 0.985, v * 2 * 0.62, j > 12 ? C.mint : tones[(i + j) % 3])
          }
        })
        // The face is a terminal: the line blinks.
        m.box(0, 4.7, 1.36, 7, 2.5, 0.5, '#0f2a23', 'flat')
        for (const [x, y] of [[-2.2, 6.5], [-1.75, 6.05], [-1.3, 5.6], [-1.75, 5.15], [-2.2, 4.8]]) m.box(x, y, 1.66, 0.5, 0.46, 0.16, C.lime, 'flat', { glow: 0.65 })
        m.box(1.2, 4.85, 1.66, 1.7, 0.42, 0.16, C.lime, 'flat', { glow: 0.65, group: 2 })
        // Arms.
        for (const [a, g] of [[-1, 3], [1, 4]])
          m.at({ x: a * 4.6, y: 5, z: -0.4, group: g }, () => {
            for (let i = 0; i < 5; i++) m.box(a * 0.1, -2.6 + i * 0.6, 0, 1.2, 0.585, 1.5, i & 1 ? '#6fd3b0' : C.mint)
            m.box(a * 0.1, -3.1, 0, 1.5, 0.7, 1.7, '#5fc39f')
          })
        // The sprout on its head.
        m.at({ y: 10, z: -0.4, group: 5 }, () => {
          m.box(0, 0, 0, 0.5, 1.3, 0.5, '#6fae3c')
          for (const a of [-1, 1]) for (let i = 0; i < 4; i++) m.box(a * (0.5 + i * 0.5), 1 + Math.sin(i * 0.9) * 0.5, 0, 0.62, 0.42, 1.2 - i * 0.18, i & 1 ? '#a5e04a' : C.lime, 'leaves', { wind: 0.2 })
        })
        // Headphones, because it listens.
        for (const a of [-1, 1]) {
          m.box(a * 4.35, 5.6, -0.4, 0.6, 1.9, 1.9, C.coral)
          m.box(a * 4.6, 5.9, -0.4, 0.3, 1.3, 1.3, C.white)
        }
        for (let i = 0; i < 13; i++) {
          const a = (i / 12) * PI
          m.box(Math.cos(a) * 4.35, 7.2 + Math.sin(a) * 2.9, -0.4, 0.6, 0.5, 0.6, i & 1 ? '#3a4166' : '#4a5280')
        }
        for (const [x, z, h] of [[-4.6, 2.6, 1.3], [4.6, 2.4, 1.6]]) {
          m.box(x, 0.3, z, 1.5, h, 1, C.steel)
          m.box(x, 0.3 + h * 0.4, z + 0.52, 1.1, h * 0.5, 0.1, '#0f2a23', 'screen')
          m.box(x, 0.3 + h, z, 1.6, 0.14, 1.1, C.grey)
        }
        return {
          lamps: [[0, 5.6, 3.2, '#c9ff7a']],
          moves: (t) => [
            [2, { glow: t % 1.1 < 0.62 ? 1.2 : 0.05 }],
            [3, { turn: turn(Z, -0.12 - Math.sin(t * 1.3) * 0.08), pivot: [-4.3, 5, -0.4] }],
            [4, { turn: turn(Z, 2.35 + Math.sin(t * 5.2) * 0.32), pivot: [4.3, 5, -0.4] }],
            [5, { turn: turn(Z, Math.sin(t * 1.9) * 0.12), pivot: [0, 10, -0.4] }],
          ],
        }
      },
    },
    {
      id: 'data',
      words: /data|import|export|sync|pipeline|etl|sql|csv|report|dashboard|analytic|metric|chart|statistic|api|server|cloud|backend/,
      what: 'a data plant',
      lines: ['Row 4,012 is a horse.', 'I sorted the bricks by feeling.', 'null walks into a bar. No one notices.', 'Backup of the backup: backed up.'],
      draw(m) {
        ;[C.teal, C.sky, C.violet].forEach((c, i) => {
          const y = 0.5 + i * 2.2,
            light = Fl.math.blend(c, '#ffffff', 0.35)
          m.at({ group: 2 + i }, () => {
            m.disc(-1.4, y, -0.6, 2.9, 1.7, c, 'plain', { cell: 0.2 })
            m.disc(-1.4, y + 1.7, -0.6, 3.05, 0.24, light, 'plain', { cell: 0.2 })
            m.disc(-1.4, y + 0.5, -0.6, 2.98, 0.2, light, 'plain', { cell: 0.2 })
          })
          for (let k = 0; k < 4; k++) m.box(-2.3 + k * 0.6, y + 1, 2.3, 0.3, 0.3, 0.14, [C.lime, C.gold, C.lime, C.coral][k], 'flat', { glow: 0.8, group: 5 + (k % 2) })
        })
        // Pipes bring in new rows.
        for (const [i, c] of [C.coral, C.gold].entries()) {
          for (let k = 0; k < 7; k++) m.box(4.7 - k * 0.5, 2 + i * 2.2, 1.2 - i * 1.6, 0.48, 0.8, 0.8, k % 3 === 2 ? C.white : c)
          for (let k = 0; k < 4 + i * 4; k++) m.box(4.9, 0.3 + k * 0.5, 1.2 - i * 1.6, 0.8, 0.48, 0.8, k % 3 === 2 ? C.white : c)
        }
        for (let i = 0; i < 4; i++) m.at({ group: 7 + i }, () => m.box(0, 0, 0, 0.6, 0.6, 0.6, [C.lime, C.pink, C.sky, C.gold][i], 'flat', { glow: 0.2 }))
        // A crane that turns, with a container on its hook.
        scaffold(m, 3.9, 0.3, -3.3, 1.2, 7.4, C.gold)
        m.at({ x: 3.9, y: 7.7, z: -3.3, group: 11 }, () => {
          m.box(0, 0, 0, 1.7, 0.9, 1.7, C.gold)
          m.box(0, 0.2, 0.5, 1.2, 0.6, 0.9, C.sky, 'flat', { glow: 0.1 })
          for (let i = 0; i < 9; i++) m.box(-1.2 - i * 0.75, 0.9 + (i & 1) * 0.05, 0, 0.76, 0.34, 0.5, i & 1 ? C.gold : '#e8a92c')
          for (let i = 0; i < 3; i++) m.box(1.1 + i * 0.7, 0.9, 0, 0.7, 0.34, 0.5, '#e8a92c')
          m.box(2.7, 0.2, 0, 0.9, 0.9, 1, C.steel)
          m.box(-6, -1.7, 0, 0.08, 2.7, 0.08, C.ink)
          m.box(-6, -2.7, 0, 1.6, 1, 0.9, C.coral)
          for (let i = 0; i < 4; i++) m.box(-6.6 + i * 0.4, -2.7, 0.47, 0.1, 1, 0.06, C.cream)
        })
        for (const [x, y, z, c] of [[-4.6, 0.3, 3.1, C.coral], [-3.6, 0.3, 3.2, C.sky], [-4.1, 1.2, 3.15, C.lime]]) m.box(x, y, z, 0.94, 0.86, 0.94, c, 'planks')
        return {
          lamps: [[-1.4, 4, 3.4, '#9fe8ff']],
          moves: (t) => [
            ...[0, 1, 2].map((i) => [2 + i, { move: [0, Math.max(0, Math.sin(t * 1.5 - i * 0.7)) * 0.12, 0] }]),
            [5, { glow: t % 0.8 < 0.4 ? 1.2 : 0.1 }],
            [6, { glow: t % 0.8 > 0.4 ? 1.2 : 0.1 }],
            ...[0, 1, 2, 3].map((i) => {
              const u = (t * 0.22 + i / 4) % 1
              return [7 + i, { move: [5.4 - u * 5.4, 7.9 + Math.sin(u * PI) * 1.8 - u * 0.6, 2.4 - u * 3], turn: turn(Y, u * 9), size: Math.sin(u * PI) + 0.001 }]
            }),
            [11, { turn: turn(Y, Math.sin(t * 0.35) * 0.9 - 0.4), pivot: [3.9, 7.7, -3.3] }],
          ],
        }
      },
    },
    {
      id: 'books',
      words: /doc|book|wiki|note|read|learn|school|course|study|story|write|library|language|teach|lesson/,
      what: 'a tower of books',
      lines: ['I read the manual. All eleven floors.', 'Chapter 7: naming things.', 'Somebody folded a corner. Unacceptable.', 'The index is off by one page.'],
      draw(m) {
        let y = 0.3
        for (const [c, w, h, d, a] of [[C.coral, 8.6, 1.3, 6.4, 0.06], [C.teal, 7.8, 1.1, 6, -0.12], [C.gold, 7.4, 1.4, 5.6, 0.14], [C.violet, 6.8, 1, 5.2, -0.05]]) {
          m.at({ y, angle: a, z: -0.6 }, () => {
            m.box(0, 0, 0, w, 0.22, d, c)
            for (let i = 0; i < 4; i++) m.box(0.16, 0.22 + ((h - 0.44) * i) / 4, 0, w - 0.5, (h - 0.44) / 4.4, d - 0.4, i & 1 ? '#f3e6cb' : C.cream)
            m.box(0, h - 0.22, 0, w, 0.22, d, c)
            m.box(-w / 2 + 0.12, 0, 0, 0.3, h, d, Fl.math.blend(c, '#1a1030', 0.18))
            for (const k of [-0.28, 0, 0.28]) m.box(k * w, h * 0.5 - 0.16, d / 2 - 0.12, 0.9, 0.3, 0.2, Fl.math.blend(c, '#ffffff', 0.5))
          })
          y += h
        }
        // The open one on top. A page turns by itself.
        const z = -0.6
        for (const a of [-1, 1]) {
          const t = turn(Z, a * 0.14)
          m.box(a * 2.25, y + 0.24, z, 4.5, 0.2, 5, C.navy, 'plain', { turn: t })
          m.box(a * 2.15, y + 0.42, z, 4.2, 0.36, 4.7, C.cream, 'plain', { turn: t })
          for (let i = 0; i < 8; i++) m.box(a * 2.1 + (i % 3 === 2 ? -0.4 : 0), y + 0.79 + a * 0 + (a * 0.14 * a * 0), z - 1.8 + i * 0.5, i % 3 === 2 ? 2.2 : 3.1, 0.05, 0.16, i === 0 ? C.coral : '#8f86a0', 'flat', { turn: t })
        }
        m.at({ y: y + 0.55, z, group: 2 }, () => {
          for (let i = 0; i < 6; i++) m.box(0.42 + i * 0.68, 0.02 + Math.sin(i * 0.55) * 0.2, 0, 0.7, 0.06, 4.5, C.white, 'plain', { glow: 0.06 })
        })
        m.box(0.1, y - 2.4, z + 2.75, 0.6, 3, 0.1, C.red)
        // A lamp to read by.
        m.disc(-4.6, 0.3, -3.2, 0.9, 0.3, C.ink)
        for (let i = 0; i < 15; i++) m.box(-4.6 + (i > 10 ? (i - 10) * 0.42 : 0), 0.6 + Math.min(i, 11) * 0.8 + (i > 10 ? 0.2 : 0), -3.2, i > 10 ? 0.5 : 0.24, i > 10 ? 0.24 : 0.82, 0.24, C.steel)
        for (let i = 0; i < 4; i++) m.box(-2.4, 9.5 - i * 0.34, -3.2 + 0, 0.9 + i * 0.42, 0.36, 0.9 + i * 0.42, i & 1 ? '#e9b53a' : C.gold)
        m.box(-2.4, 8.1, -3.2, 1.3, 0.24, 1.3, '#fff0b8', 'flat', { glow: 0.7 })
        for (const [x, c, k] of [[4.3, C.pink, 0], [4.7, C.sky, 1], [5.1, C.lime, 2]]) m.box(x, 0.3, 2.6 - k * 0.1, 0.36, 2.2 - k * 0.3, 1.7, c)
        return {
          lamps: [[-1.6, 7.2, -1, '#ffe29a'], [0, 2.4, 3.6]],
          moves: (t) => {
            const u = smooth(0.1, 0.75, (t * 0.28) % 1)
            return [[2, { turn: turn(Z, 0.16 + u * (PI - 0.32)), size: 1, pivot: [0, y + 0.55, z] }]]
          },
        }
      },
    },
    {
      id: 'piggy',
      words: /money|budget|bank|invoice|financ|pay|tax|price|cost|sav(e|ing)|expense|salary/,
      what: 'a piggy bank',
      lines: ['Two cents in. Feature request: more cents.', 'I rounded up. For morale.', 'It is empty? It is lean.', 'Tax deductible bricks. I hope.'],
      draw(m) {
        const pig = ['#ff9fbf', '#ff8fb3', '#ffb0cb']
        m.at({ y: 4.4, z: -0.5, group: 2, angle: -PI / 2 - 0.45 }, () => {
          m.ball(-0.3, 0, 0, 3, pig[0], 'plain', { cell: 0.34, squash: 0.92, paint: (a, b, c) => (a * a + b * b + c * c < 4 ? null : pig[(Math.floor(a * 2) + Math.floor(b * 2) + 40) % 3]) })
          for (const x of [-1.9, 1.2]) for (const z of [-1.3, 1.3]) {
            m.box(x, -3.8, z, 1.1, 1.6, 1.1, pig[1])
            m.box(x, -4.1, z, 1.2, 0.34, 1.2, '#d9668f')
          }
          m.box(2.9, -0.6, 0, 1, 1.6, 2, pig[2])
          for (const z of [-0.45, 0.45]) m.box(3.42, -0.1, z, 0.1, 0.6, 0.36, '#c4567d')
          for (const z of [-1, 1]) {
            m.box(2.1, 0.9, z * 1.5, 0.5, 0.56, 0.3, C.ink)
            m.box(1.1, 2.2, z * 1.4, 0.9, 1.1, 0.5, pig[1], 'plain', { turn: turn(X, z * 0.3) })
          }
          for (const [x, y] of [[-3.4, 0.2], [-3.7, 0.55], [-3.5, 0.95], [-3.2, 0.75]]) m.box(x, y, 0, 0.34, 0.34, 0.34, '#e87fa6')
          m.box(-0.3, 2.62, 0, 1.9, 0.24, 0.5, '#7a2c4a')
        })
        m.at({ x: -0.3, y: 9, z: -0.5, group: 3 }, () => {
          dial(m, 0, 0, 0, 1.1, 0.3, C.gold, 'plain', { shine: 1, glow: 0.12 })
          dial(m, 0, 0, 0, 0.8, 0.4, '#ffe08a', 'plain', { shine: 1, glow: 0.12 })
          m.box(0, -0.5, 0, 0.26, 1, 0.5, '#c98a1c')
        })
        for (const [x, z, n] of [[-4.6, 2.6, 6], [-3.4, 3.2, 3], [4.6, 2.4, 9], [4.9, 0.8, 4], [3.6, 3.2, 2]])
          for (let i = 0; i < n; i++) m.disc(x + (i & 1) * 0.06, 0.3 + i * 0.3, z, 0.62, 0.28, i & 1 ? '#f0b02e' : C.gold, 'plain', { cell: 0.2, shine: 1 })
        return {
          lamps: [[0, 3, 3.6]],
          moves: (t) => {
            const u = (t * 0.45) % 1,
              fall = u < 0.55 ? 0 : (u - 0.55) / 0.45
            return [
              [2, { size: 1 + (u < 0.08 ? Math.sin((u / 0.08) * PI) * 0.05 : 0), pivot: [0, 0.4, -0.5] }],
              [3, { turn: turn(Y, u < 0.55 ? u * 11.4 : 0), move: [0, -fall * fall * 3.2, 0], size: fall > 0.86 ? 0.001 : smooth(0, 0.12, u), pivot: [-0.3, 9, -0.5] }],
            ]
          },
        }
      },
    },
    {
      id: 'garden',
      words: /garden|plant|farm|flower|nature|green|weather|pet|animal|cat|dog|health|fit|sport|yoga|run/,
      what: 'a greenhouse',
      lines: ['Growth, but the literal kind.', 'I watered the servers. Sorry.', 'A bug! Oh. A ladybug.', 'Pruned the branches. The git ones, too.'],
      draw(m) {
        for (let i = 0; i < 2; i++) m.box(-1.6, 0.3 + i * 0.4, -0.8, 7.2 - i * 0.3, 0.4, 6 - i * 0.3, i ? '#e6d2b0' : '#c9b08c', 'stone')
        // Ribs of a glass roof.
        for (let k = 0; k < 6; k++) {
          const z = -3.4 + k * 1.04
          for (let i = 0; i < 17; i++) {
            const a = (i / 16) * PI
            m.box(-1.6 + Math.cos(a) * 3.3, 1.1 + Math.sin(a) * 4.4, z, 0.26, 0.5, 0.2, C.white, 'plain', { turn: turn(Z, a) })
          }
        }
        for (let i = 1; i < 9; i++) {
          const a = (i / 9) * PI
          m.box(-1.6 + Math.cos(a) * 3.3, 1.2 + Math.sin(a) * 4.4, -0.8, 0.14, 0.14, 5.3, C.mint)
        }
        for (const [x, z, c] of [[-3.4, -2, C.coral], [-3.4, 0.6, C.gold], [0.2, -2, C.pink], [0.2, 0.6, C.violet]]) {
          m.box(x, 1.1, z, 1.8, 0.4, 1.9, '#7a4d33')
          for (let i = 0; i < 6; i++) {
            const h = 0.7 + r() * 1.3,
              u = x - 0.6 + (i % 3) * 0.6,
              v = z - 0.4 + (i > 2 ? 0.8 : 0)
            m.box(u, 1.5, v, 0.12, h, 0.12, '#4f9c45', 'flat', { wind: 0.2 })
            m.box(u, 1.5 + h, v, 0.5, 0.42, 0.5, i & 1 ? c : C.cream, 'leaves', { wind: 0.2 })
          }
        }
        // A sunflower that follows the sun.
        for (let i = 0; i < 15; i++) m.box(3.7 + Math.sin(i * 0.24) * 0.3, 0.3 + i * 0.52, 0, 0.44, 0.54, 0.44, i & 1 ? '#4f9c45' : '#5fb04e')
        for (const [y, a] of [[2.4, 1], [4, -1], [5.4, 1]]) for (let k = 0; k < 3; k++) m.box(3.9 + a * (0.5 + k * 0.5), y + k * 0.2, 0, 0.6, 0.2, 0.8 - k * 0.2, '#6fc257', 'leaves', { wind: 0.2 })
        m.at({ x: 3.8, y: 8.7, z: 0.4, group: 2 }, () => {
          ring(m, 0, 0, 0, 1.95, 16, [1.2, 0.56, 0.24], (i) => (i & 1 ? C.gold : '#ffb52e'))
          ring(m, 0, 0, 0.1, 1.5, 12, [0.9, 0.5, 0.24], '#ffdf7a')
          dial(m, 0, 0, 0.2, 1.2, 0.36, '#7a4a26')
          for (const [x, y] of [[-0.6, 0.3], [-0.36, 0.06], [-0.6, -0.2]]) m.box(x, y, 0.42, 0.28, 0.26, 0.1, C.cream)
          m.box(0.42, -0.36, 0.42, 0.6, 0.2, 0.1, C.cream)
        })
        for (const [x, z] of [[4.2, 3], [-4.9, 3.2]]) {
          m.box(x, 0.3, z, 0.9, 0.8, 0.9, C.coral)
          m.box(x, 1.1, z, 1.1, 0.9, 1.1, '#5fb04e', 'leaves', { wind: 0.2 })
        }
        return {
          lamps: [[-1.6, 3.4, -0.6, '#fff0b8']],
          moves: (t) => [[2, { turn: spin(turn(Y, Math.sin(t * 0.5) * 0.5 - 0.2), turn(Z, Math.sin(t * 1.1) * 0.08)), pivot: [3.8, 8.7, 0] }]],
        }
      },
    },
    {
      id: 'rocket',
      words: /.^/,
      what: 'a rocket',
      lines: ['It is not rocket science. Oh wait.', 'Three, two, one, npm install.', 'Which way is up? Asking for a friend.', 'T minus one coffee.'],
      draw(m) {
        ;[4.4, 3.7].forEach((R, i) => m.disc(0, 0.3 + i * 0.3, -0.4, R, 0.3, i ? '#7d849c' : C.steel, 'stone'))
        ring(m, 0, 0.62, -0.4, 4, 16, [0.5, 0.06, 0.5], (i) => (i & 1 ? C.gold : C.ink), { flat: true, look: 'flat' })
        // The tower with its arms.
        scaffold(m, -3.9, 0.6, -1.6, 1.7, 10.4, C.red)
        for (const y of [3.6, 6.4, 9.2]) {
          m.box(-3.9, y, -1.6, 2.2, 0.16, 2.2, C.plank, 'planks')
          m.box(-2.4, y + 0.3, -1, 1.6, 0.24, 0.4, C.red)
        }
        m.box(-3.9, 11, -1.6, 0.4, 0.5, 0.4, C.coral, 'flat', { glow: 0.9, group: 5 })
        m.at({ y: 1.7, z: -0.4, group: 2 }, () => {
          for (let i = 0; i < 18; i++) {
            const R = i < 2 ? 1.35 : i < 13 ? 1.62 : 1.62 - (i - 12) * 0.25,
              c = i === 3 || i === 11 ? C.coral : i > 12 ? (i & 1 ? '#ff8a6b' : C.coral) : i & 1 ? '#eef2fb' : C.white
            m.disc(0, i * 0.52, 0, Math.max(0.3, R), 0.53, c, 'plain', { cell: 0.28, shine: 0.8 })
          }
          dial(m, 0, 5, 1.62, 0.86, 0.3, C.navy)
          dial(m, 0, 5, 1.72, 0.62, 0.24, '#bfe9ff', 'flat', { glow: 0.3 })
          for (const [x, y] of [[-0.3, 5.12], [-0.14, 4.96], [-0.3, 4.8]]) m.box(x, y, 1.88, 0.16, 0.16, 0.08, C.ink)
          m.box(0.2, 4.76, 1.88, 0.34, 0.12, 0.08, C.ink)
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * TAU + PI / 4,
              c = Math.cos(a),
              n = Math.sin(a)
            for (let i = 0; i < 4; i++) m.box(c * (1.7 + i * 0.36), -0.5 - i * 0.14 + 0, n * (1.7 + i * 0.36), 0.5, 2.6 - i * 0.5, 0.36, i & 1 ? '#e2503f' : C.coral, 'plain', { turn: turn(Y, -a) })
          }
          m.disc(0, -0.5, 0, 0.95, 0.5, C.ink)
          m.disc(0, 9.3, 0, 0.3, 0.7, C.lime, 'flat', { glow: 0.4 })
        })
        m.at({ y: 1.2, z: -0.4, group: 3 }, () => {
          for (const [i, c] of ['#fff6cf', '#ffd45c', '#ff9c42', '#ff6b3d'].entries()) m.disc(0, -0.7 - i * 0.6, 0, 0.9 - i * 0.2, 0.62, c, 'flat', { glow: 0.95, air: true })
        })
        for (const [x, z, c] of [[4.4, 2.6, C.sky], [4.9, 1.2, C.lime], [3.9, 3.5, C.gold]]) {
          m.disc(x, 0.3, z, 0.5, 1.1, c, 'plain', { cell: 0.17 })
          m.disc(x, 1.4, z, 0.38, 0.2, C.white, 'plain', { cell: 0.17 })
        }
        return {
          lamps: [[0, 2, 3, '#ffb45c'], [0, 7, 3]],
          smoke: [[1.6, 0.8, 1.2], [-1.4, 0.8, 1.6]],
          flight: 2,
          moves: (t, { fly = 0 } = {}) => [
            [2, { move: [Math.sin(t * 23) * 0.02 * (fly > 0 ? 1 : 0.4), fly, 0], pivot: [0, 1.7, -0.4] }],
            [3, { move: [0, fly, 0], size: (fly > 0 ? 1.5 : 0.62) + Math.sin(t * 31) * 0.16, pivot: [0, 1.2, -0.4] }],
            [5, { glow: t % 1.2 < 0.5 ? 1.3 : 0.05 }],
          ],
        }
      },
    },
  ]

  /** The name counts first, then the idea. Whoever writes something new gets a rocket. */
  function choose(name = '', idea = '') {
    const rocket = list.at(-1)
    for (const text of [name, idea]) {
      const t = text.toLowerCase().replace(/[-_]/g, ' ')
      let best = null,
        at = 1e9
      for (const w of list) {
        const i = t.search(w.words)
        if (i >= 0 && i < at) {
          at = i
          best = w
        }
      }
      if (best) return best
    }
    return rocket
  }
  /** All boxes of a project, and what moves in it. */
  function make(kind, name) {
    r = random(name.length * 31 + 5)
    const m = Fl.boxes.model(),
      { x, z } = Fl.land.site
    let made, floor
    m.at({ x, z }, () => {
      plot(m, name)
      floor = m.list.length
      made = kind.draw(m)
    })
    const move = (p) => [p[0] + x, p[1], p[2] + z]
    return {
      list: m.list,
      floor, // so many of them are the plot and the sign
      smoke: (made.smoke ?? []).map(move),
      lamps: (made.lamps ?? []).map(([a, b, c, hex]) => ({ x: a + x, y: b, z: c + z, color: hex ? Fl.math.light(hex, 1.2) : Fl.houses.lamp, reach: 8, power: 1.2 })),
      moves: (t, more) => (made.moves?.(t, more) ?? []).map(([g, v]) => [g, { ...v, pivot: v.pivot ? move(v.pivot) : [x, 0, z] }]),
      flight: made.flight,
      high: Math.max(...m.list.map((b) => b.y + b.h / 2)),
    }
  }
  return { list, choose, make, C }
})()
