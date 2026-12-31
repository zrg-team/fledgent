/**
 * What a project brings along: a board for its tasks, a tower that sees who works on what, a book that everybody
 * reads from, and a tree that grows with everything the project learns. Names and jobs are the ones of the app.
 */
Fl.places = (() => {
  const { turn, spin, random, clamp, ease, mix, smooth, rotate, PI, TAU } = Fl.math
  const { colors: C } = Fl.houses,
    { roofs } = C
  const BOOK = 84,
    PAGE = 85,
    DISH = 86,
    CROWN = 87
  const night = '#16203a',
    LIME = '#c9f55c'
  /** A round plate that stands upright and looks to the front. */
  function plate(m, x, y, z, R, deep, hex, more = {}) {
    const n = Math.round((R * 2) / 0.24),
      s = (R * 2) / n
    for (let i = 0; i < n; i++) {
      const v = -R + (i + 0.5) * s,
        half = Math.round(Math.sqrt(Math.max(0, R * R - v * v)) / s) * s
      if (half > 0) m.box(x, y + v - s / 2, z, half * 2, s * 1.001, deep, hex, 'flat', more)
    }
  }

  // ---- Tasks -------------------------------------------------------------------------------------------------------
  const COLUMNS = [-2.75, 0, 2.75]
  function board(m) {
    for (const a of [-1, 1]) {
      m.box(a * 4.4, -0.5, 0, 1.1, 0.9, 1.1, C.stone, 'stone')
      m.box(a * 4.4, 0.3, 0, 0.5, 6.4, 0.5, C.beam, 'planks')
      m.box(a * 4.4, 3.6, 0.3, 0.7, 0.2, 0.7, C.wood, 'planks')
    }
    m.box(0, 1.1, 0, 8.4, 5.3, 0.36, night)
    for (const y of [0.98, 6.34]) m.box(0, y, 0.04, 9, 0.26, 0.56, C.wood, 'planks')
    COLUMNS.forEach((x, i) => {
      m.box(x, 1.3, 0.2, 2.56, 4.1, 0.12, '#24335a')
      m.box(x, 5.42, 0.22, 2.56, 0.72, 0.16, ['#9db8ff', '#ffb65c', LIME][i], 'flat', { glow: 0.12 })
      Fl.letters.write(m, ['TO DO', 'DOING', 'DONE'][i], { x, y: 5.52, z: 0.32, size: 0.074, deep: 0.06, color: '#1a2036' })
    })
    // A roof, so that no task gets wet.
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) m.box(0, 6.6 + i * 0.24, s * (1.12 - i * 0.24), 9.6, 0.28, 0.46, roofs.red[1 + (i & 1)], 'tiles')
    m.box(0, 7.78, 0, 9.8, 0.24, 0.46, roofs.red[0], 'tiles')
    for (const a of [-1, 1]) m.box(a * 4.4, 5.1, 0.46, 0.36, 0.5, 0.36, C.warm, 'flat', { night: 1, glow: 0.3 })
  }
  /** Small sheets with a colored edge, two lines and the one who has it. */
  const cards = Array.from({ length: 9 }, (_, k) => ({ column: k % 3, x: null, y: 0, sign: k % 2 ? 3 + ((k * 5) % 14) : (k / 2) % 3, up: 0, k }))
  let next = 0,
    turnOf = 0
  function sheets(p, t, dt, sparks, plates, u) {
    if (t > next) {
      next = t + 1.15
      const c = cards[turnOf++ % cards.length]
      c.column = (c.column + 1) % 3
      c.up = 1
      // A new task comes in where a done one has left.
      if (!c.column) c.x = null
    }
    const q = turn([0, 1, 0], p.angle),
      put = (x, y, z, w, h, d, hex, more) => {
        const o = rotate(q, [x, y, z])
        sparks.box(p.x + o[0], p.y + o[1], p.z + o[2], w * u, h * u, d, hex, { look: 0, turn: q, ...more })
      }
    const rows = [0, 0, 0]
    for (const c of [...cards].sort((a, b) => a.k - b.k)) {
      const x = COLUMNS[c.column],
        y = 4.82 - rows[c.column]++ * 0.88
      if (c.x === null) {
        c.x = x
        c.y = y
        c.size = 0
      }
      c.size = ease(c.size ?? 1, 1, 6, dt)
      c.x = ease(c.x, x, 5, dt)
      c.y = ease(c.y, y, 7, dt)
      c.up = ease(c.up, 0, 2.4, dt)
      const z = 0.36 + Math.sin(c.up * PI) * 0.9,
        s = c.size,
        { color } = Fl.signs.all[c.sign]
      put(c.x, c.y, z, 2.2 * s, 0.74 * s, 0.1, c.column === 2 ? '#dff5b4' : '#f4f7ff')
      put(c.x - 1.02 * s, c.y, z + 0.03, 0.14 * s, 0.74 * s, 0.1, color, { glow: 0.2 })
      put(c.x + 0.26 * s, c.y + 0.15, z + 0.06, 1.3 * s, 0.1 * s, 0.04, '#6a7796')
      put(c.x + 0.06 * s, c.y - 0.12, z + 0.06, 0.9 * s, 0.1 * s, 0.04, '#a7b2cc')
      const o = rotate(q, [c.x - 0.68 * s, c.y, z + 0.3])
      plates.add(c.sign, p.x + o[0], p.y + o[1], p.z + o[2], 0.24 * s * u, 1, 0)
    }
  }

  // ---- Running -----------------------------------------------------------------------------------------------------
  function tower(m) {
    m.disc(0, -0.7, 0, 2.5, 1.2, C.stone, 'stone')
    m.disc(0, 0.5, 0, 2.1, 0.3, '#c9b8ad', 'stone')
    for (let i = 0; i < 9; i++) m.disc(0, 0.8 + i * 0.86, 0, 1.62 - i * 0.055, 0.87, i & 1 ? '#fff3d6' : '#f1e2bd')
    m.box(0, 0.6, 1.66, 1, 1.7, 0.2, C.beam)
    m.box(0, 0.6, 1.74, 0.76, 1.5, 0.14, C.wood, 'planks')
    for (const [a, y] of [[-1, 3], [1, 4.4], [-1, 5.8]]) m.box(a * 1.36, y, 0.2, 0.3, 0.8, 0.6, C.warm, 'flat', { night: 0.9 })
    // The round screen: everybody who works is a point on it.
    plate(m, 0, 5.1, 1.5, 1.72, 0.3, C.beam)
    plate(m, 0, 5.1, 1.62, 1.5, 0.24, '#0e2a2c', { glow: 0.14 })
    for (const R of [0.55, 1.05]) for (let i = 0; i < 20; i++) m.box(Math.cos((i / 20) * TAU) * R, 5.06 + Math.sin((i / 20) * TAU) * R, 1.76, 0.09, 0.09, 0.05, '#2f9f97', 'flat', { glow: 0.3 })
    // A gallery below the lamp.
    m.disc(0, 8.5, 0, 2.3, 0.34, C.wood, 'planks')
    for (let i = 0; i < 14; i++) m.box(Math.cos((i / 14) * TAU) * 2.1, 8.84, Math.sin((i / 14) * TAU) * 2.1, 0.12, 0.7, 0.12, C.beam)
    m.disc(0, 8.84, 0, 1.25, 1.5, '#aef3ff', 'flat', { night: 1, glow: 0.24 })
    for (let i = 0; i < 6; i++) m.disc(0, 10.3 + i * 0.3, 0, 1.75 - i * 0.28, 0.32, roofs.green[1 + (i & 1)], 'tiles')
    m.at({ y: 12, group: DISH }, () => {
      m.box(0, 0, 0, 0.2, 1.5, 0.2, C.ink)
      for (let i = -2; i <= 2; i++) m.box(i * 0.5, 0.9 + Math.abs(i) * 0.05, 0.26 - Math.abs(i) * -0.1, 0.52, 1.3 - Math.abs(i) * 0.16, 0.16, '#eef2fb')
      m.box(0, 1.4, 0.8, 0.12, 0.12, 0.9, C.ink)
      m.box(0, 1.36, 1.2, 0.24, 0.24, 0.24, '#ff7a5c', 'flat', { glow: 0.9 })
    })
  }
  function radar(p, t, sparks, u) {
    const q = turn([0, 1, 0], p.angle),
      put = (x, y, z, w, h, d, hex, more) => {
        const o = rotate(q, [x, y, z])
        sparks.box(p.x + o[0], p.y + o[1], p.z + o[2], w * u, h * u, d, hex, { turn: q, ...more })
      }
    const a = t * 1.9
    for (let i = 1; i < 8; i++) put(Math.sin(a) * i * 0.19, 5.1 + Math.cos(a) * i * 0.19, 1.82, 0.16, 0.16, 0.05, '#79e2c1', { glow: 0.7 })
    for (let k = 0; k < 13; k++) {
      const at = k * 2.4 + Math.sin(t * 0.2 + k) * 0.3,
        R = 0.3 + ((k * 0.37) % 1) * 1.04,
        // A point is bright when the hand has just gone over it.
        since = (((a - at) % TAU) + TAU) % TAU,
        s = 0.13 + Math.exp(-since * 1.1) * 0.13
      put(Math.sin(at) * R, 5.1 + Math.cos(at) * R, 1.84, s, s, 0.05, Fl.signs.all[(k * 4) % 17].color, { glow: 0.25 + Math.exp(-since) * 0.7 })
    }
  }

  // ---- Memory ------------------------------------------------------------------------------------------------------
  function book(m) {
    m.disc(0, -0.9, 0, 3.4, 1.1, C.stone, 'stone')
    m.disc(0, 0.2, 0, 2.9, 0.26, '#c9b8ad', 'stone')
    m.box(0, 0.3, -0.7, 2, 1.6, 1.2, C.beam, 'planks')
    m.box(0, 0.4, 0.5, 5.4, 0.5, 0.5, C.wood, 'planks')
    for (const a of [-1, 1]) {
      m.box(a * 2.9, 0.3, 1, 0.18, 1.9, 0.18, C.beam)
      m.box(a * 2.9, 2.1, 1, 0.42, 0.5, 0.42, C.warm, 'flat', { night: 1, glow: 0.3 })
      m.box(a * 2.9, 2.6, 1, 0.56, 0.14, 0.56, C.ink)
    }
    // It is drawn as if it lay on a table, and stands up in `move`.
    m.at({ y: 1.6, group: BOOK }, () => {
      for (const a of [-1, 1]) {
        m.box(a * 1.76, -0.24, 0, 3.5, 0.2, 4.7, '#7450a6')
        for (let i = 0; i < 6; i++) {
          const x = 0.3 + i * 0.54
          m.box(a * x, -0.06, 0, 0.56, 0.3 + Math.sin(((i + 1.2) / 7) * PI) * 0.26, 4.3, i & 1 ? '#fff6e2' : '#fdf0d6')
        }
        for (let row = 0; row < 8; row++) {
          const wide = row === 7 ? 1.1 : 1.7 + ((row * 7) % 5) * 0.16,
            bright = (row + (a > 0 ? 2 : 0)) % 4 === 1
          m.box(a * 1.7 - (2.5 - wide) / 2, 0.47, -1.62 + row * 0.46, wide, 0.06, 0.16, bright ? '#79b23c' : '#b5a48f', 'flat', { glow: bright ? 0.25 : 0 })
        }
      }
      m.box(0, -0.2, 0, 0.34, 0.24, 4.7, '#54387c')
      m.box(0.5, 0.4, 2.5, 0.3, 0.06, 1.1, '#ff7a5c')
    })
    m.at({ y: 1.6, group: PAGE }, () => {
      m.box(1.7, 0.42, 0, 3.1, 0.04, 4.1, '#fffaf0')
      for (let row = 0; row < 7; row++) m.box(1.6, 0.46, -1.5 + row * 0.46, 2 + (row % 3) * 0.2, 0.03, 0.14, '#c9b9a4', 'flat')
    })
  }
  function words(p, t, sparks, u) {
    // What everybody knows rises from the pages.
    for (let i = 0; i < 20; i++) {
      const v = (t * 0.16 + i * 0.618) % 1,
        a = i * 2.4 + t * 0.2,
        s = (0.1 + (i % 3) * 0.05) * Math.sin(v * PI) * u
      sparks.box(p.x + Math.sin(a) * (1.7 - v * 0.7) - v * 0.8, p.y + 2 + v * 5.4, p.z + 0.6 + Math.cos(a) * (1.1 - v * 0.6), s, s, s, i % 3 ? LIME : '#fff3c4', { glow: 0.85, turn: turn([0.3, 1, 0.2], t + i) })
    }
  }

  // ---- Skills ------------------------------------------------------------------------------------------------------
  const fruits = []
  function tree(m) {
    const bark = ['#7a4630', '#8c5438', '#6b3c2a'],
      r = random(12)
    for (let i = 0; i < 11; i++) m.box(Math.sin(i * 0.5) * 0.18, i * 0.46 - 0.4, Math.cos(i * 0.7) * 0.14, 1.75 - i * 0.09, 0.48, 1.6 - i * 0.08, bark[i % 3], 'planks')
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3
      m.box(Math.cos(a) * 1.15, -0.4, Math.sin(a) * 1.1, 0.7, 0.62, 0.7, bark[k % 3], 'planks')
      m.box(Math.cos(a) * 1.7, -0.4, Math.sin(a) * 1.6, 0.46, 0.3, 0.46, bark[(k + 1) % 3], 'planks')
    }
    for (const [x, y, z, l, a] of [[1, 4.2, 0.2, 2.4, -0.8], [-1, 4, 0.3, 2.4, 0.85], [0.1, 4.4, 0.9, 1.8, 0.1]]) m.box(x, y, z, 0.42, l, 0.42, bark[1], 'planks', { turn: turn([0, 0, 1], a) })
    // A house for whoever looks after it.
    m.box(1.5, 2.1, 0.9, 1.7, 0.16, 1.5, C.plank, 'planks')
    m.box(1.6, 2.26, 0.8, 1.2, 1, 1, C.cream)
    for (let i = 0; i < 3; i++) m.box(1.6, 3.26 + i * 0.22, 0.8, 1.6 - i * 0.44, 0.24, 1.4, roofs.blue[1 + (i & 1)], 'tiles')
    m.box(1.5, 2.3, 1.32, 0.4, 0.7, 0.06, C.warm, 'flat', { night: 0.9 })
    for (let i = 0; i < 5; i++) m.box(2.2, 0.2 + i * 0.42, 1.5, 0.6, 0.08, 0.1, C.wood)
    m.at({ group: CROWN }, () => {
      const balls = [[0, 7, 0, 2.5, 2.1], [1.9, 6, 0.6, 1.7, 1.5], [-1.9, 6.2, 0.2, 1.8, 1.5], [0.3, 8.8, -0.2, 1.6, 1.4], [-0.2, 6, 1.7, 1.6, 1.3], [0.4, 6.1, -1.7, 1.6, 1.3]],
        tones = ['#2b8a4e', '#4aa84a', '#7cc83f', '#aee052', '#dcff8c']
      m.blob(balls, (x, y, z) => tones[Math.round(clamp((y - 4.7) / 5.4 + (x - z) * -0.03 + (r() - 0.5) * 0.22) * 4)], 'leaves', { cell: 0.46, wind: 0.12 })
    })
    for (let k = 0; k < 14; k++) {
      const a = k * 2.399,
        y = 5.2 + (k / 14) * 4,
        R = 2.5 * Math.sqrt(Math.max(0.1, 1 - ((y - 6.9) / 3) ** 2)) + (y < 7 ? 0.7 : 0)
      fruits.push([Math.sin(a) * R, y - 0.2, Math.cos(a) * R])
    }
  }
  /** Each skill is a fruit, and it belongs to everybody. */
  function crown(p, t, sparks, u, size) {
    const n = Math.round(mix(6, fruits.length, clamp(size)))
    fruits.slice(0, n).forEach(([x, y, z], k) => {
      const s = (0.34 + Math.sin(t * 1.7 + k * 2) * 0.03) * u,
        g = mix(0.72, 1.12, size),
        at = [p.x + x * g, p.y + 4.6 + (y - 4.6) * g + Math.sin(t * 1.1 + k) * 0.05, p.z + z * g]
      sparks.box(...at, s, s, s, Fl.signs.all[(k * 4) % 17].color, { glow: 0.42, turn: turn([0, 1, 0], k + t * 0.4) })
      sparks.box(at[0], at[1] + s * 0.7, at[2], 0.07 * u, 0.2 * u, 0.07 * u, '#6b3c2a')
    })
  }

  // `w` and `d` are half of the room that each one needs, `after` is when it comes: how far behind the edge of the wave.
  const at = [
    { id: 'tasks', name: 'Tasks', x: -4.6, z: 7.2, w: 4.4, d: 2, high: 8, angle: -0.26, after: 14, draw: board },
    { id: 'running', name: 'Running', x: 22.6, z: -9.4, w: 2.4, d: 2.4, high: 13.6, angle: -0.42, after: 29, draw: tower },
    { id: 'memory', name: 'Memory', x: 9.8, z: 17.4, w: 3.4, d: 2.8, high: 5.4, angle: -0.36, after: 27, draw: book },
    { id: 'skills', name: 'Skills', x: -6.5, z: -9.2, w: 2.6, d: 2.6, high: 10.4, angle: 0, after: 43, draw: tree },
  ].map((p) => {
    p.y = 0
    p.away = Math.hypot(p.x - Fl.land.site.x, p.z - Fl.land.site.z)
    return p
  })
  const [tasks, running, memory, skills] = at
  let grown = 0.35
  const places = {
    at,
    /** How big the tree is, from 0 to 1. It gets there by itself. */
    grown: 0.35,
    /** Everything on them that moves. `far` is how far the wave has come. */
    move(R, t, dt, far, sparks, plates) {
      for (const p of at) p.up = smooth(0, 1, clamp((far - p.away - p.after - 6) / 7))
      grown = ease(grown, places.grown, 2.2, dt)
      const lay = spin(turn([0, 1, 0], memory.angle), turn([1, 0, 0], 0.86)),
        pivot = [memory.x, memory.y + 1.6, memory.z]
      R.group(BOOK, { turn: lay, pivot })
      // A page turns now and then.
      const v = smooth(0, 1, clamp((t % 4.2) / 1.3))
      R.group(PAGE, { turn: spin(lay, turn([0, 0, 1], v * PI)), pivot })
      R.group(DISH, { turn: turn([0, 1, 0], t * 0.9), pivot: [running.x, 0, running.z] })
      R.group(CROWN, { size: mix(0.72, 1.12, grown) * (1 + Math.sin(t * 0.8) * 0.006), pivot: [skills.x, skills.y + 4.6, skills.z] })
      if (tasks.up > 0) sheets(tasks, t, dt, sparks, plates, tasks.up)
      if (running.up > 0) radar(running, t, sparks, running.up)
      if (memory.up > 0) words(memory, t, sparks, memory.up)
      if (skills.up > 0) crown(skills, t, sparks, skills.up, grown)
    },
  }
  return places
})()
