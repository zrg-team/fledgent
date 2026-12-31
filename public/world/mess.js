/**
 * The same village before there is a project. Every house was built by somebody, only nobody asked the others: one
 * stands on its roof, two share one plot, and a bridge does not meet itself. All of it waits for the wave that starts
 * at the project. When it comes by, everything flies to its place, and what has to grow begins to grow.
 */
Fl.mess = (kit, land, town) => {
  const { random, turn, spin, rotate, clamp, mix, smooth, PI } = Fl.math
  const { site } = land,
    list = town.model.list,
    C = Fl.houses.colors,
    r = random(19)
  const GROUPS = 48, // first group of the parts that fly in one piece
    Y = [0, 1, 0],
    Z = [0, 0, 1],
    X = [1, 0, 0]
  const away = (x, z) => Math.hypot(x - site.x, z - site.z)

  // ---- Whole parts: walls and roofs ----------------------------------------------------------------------------------
  /** Where a house is instead: x and z, how it lies there, how high, and the same for a roof of its own. */
  const wrong = [
    // half in the ground
    { x: -4.4, z: -7.4, q: spin(turn(Z, 0.42), turn(Y, 0.5)), y: -1.7 },
    // two houses in one place
    { x: -11.6, z: 0.4, q: turn(Y, 0.35), y: 0 },
    // upside down
    { x: -2.2, z: 9.6, q: spin(turn(Z, PI + 0.16), turn(Y, 0.3)), y: 4.5 },
    // one house on top of another one
    { x: -15.4, z: -8.4, q: turn(Y, 0.24), y: 0 },
    { x: -15, z: -8.6, q: spin(turn(Z, -0.2), turn(Y, 0.9)), y: 5.1 },
    // a roof that never found its walls
    { x: 7.4, z: 9.4, q: turn(Y, -0.36), y: 0, roof: { x: 13.6, z: 7.2, q: turn(Y, 0.7), y: 0 } },
    { x: -26, z: 6.4, q: spin(turn(X, 0.5), turn(Y, 0.4)), y: -0.8 },
    // the roof first, the walls on their side
    { x: -17.4, z: 9.2, q: spin(turn(X, PI / 2), turn(Y, 0.2)), y: 2, roof: { x: 1.8, z: 3.2, q: turn(Y, -0.5), y: 0 } },
    // the roof as a bowl
    { x: 0.4, z: -13, q: turn(Y, 0.3), y: 0, roof: { x: 0.4, z: -13, q: spin(turn(Z, PI), turn(Y, 0.1)), y: 2.3 } },
    { x: -10.4, z: 1.3, q: spin(turn(Z, 0.06), turn(Y, 1.02)), y: 0.4 },
  ]
  const parts = []
  /** A part gets a group. `from` is where its middle is at first, and how it is turned there. */
  function part(boxes, middle, from, q, group = GROUPS + parts.length) {
    for (const b of boxes) {
      b.group = group
      b.rigid = true
    }
    const far = Math.hypot(from[0] - middle[0], from[2] - middle[2])
    const p = { group, middle, from, q, boxes, start: away(from[0], from[2]), takes: 11 + far * 0.55, high: 1.6 + far * 0.24 }
    parts.push(p)
    return p
  }
  const boxesOf = (t) => list.slice(t.from, t.to)
  let house = 0
  for (const t of town.things) {
    if (t.kind === 'house') {
      const w = wrong[house++],
        boxes = boxesOf(t),
        s = t.s,
        eaves = t.y + 3 * s
      /** The point `up` above the floor of the house, when the house is at this other place. */
      const put = ({ x, z, q, y }, up) => {
        const o = rotate(q, [0, up * s, 0])
        return [x + o[0], y + o[1], z + o[2]]
      }
      part(boxes.filter((b) => b.y < eaves), [t.x, t.y + 1.4 * s, t.z], put(w, 1.4), w.q)
      const roof = w.roof
      part(boxes.filter((b) => b.y >= eaves), [t.x, t.y + 4.5 * s, t.z], roof ? [roof.x, roof.y + 1.5 * s, roof.z] : put(w, 4.5), (roof ?? w).q)
    } else if (t.kind === 'mill') {
      const boxes = boxesOf(t).filter((b) => !b.group),
        q = spin(turn(Z, 0.3), turn(X, 0.12))
      part(boxes, [t.x, t.y, t.z], [t.x + 0.6, t.y - 1.6, t.z + 0.4], q)
    } else if (t.kind === 'mast') part(boxesOf(t), [t.x, t.y + 5, t.z], [20.4, 1.9, 8.6], spin(turn(Y, 0.5), turn(Z, PI / 2)))
  }
  // The sails of the mill have a group of their own, because they turn.
  const sails = { from: [-9.6, 0.5, -11.4], q: turn(X, -PI / 2 + 0.1), start: away(-9.6, -11.4), takes: 22 }

  // ---- Single boxes --------------------------------------------------------------------------------------------------
  for (const t of town.things) {
    const boxes = boxesOf(t)
    if (t.kind === 'plant' || t.kind === 'bridge' || t.kind === 'fall') {
      // Some trees were always there.
      if (t.kind === 'plant' && boxes.length > 12 && r() < 0.16) continue
      const takes = 7 + r() * 5
      for (const b of boxes) {
        const x = t.x ?? b.x,
          z = t.z ?? b.z
        b.start = away(x, z) + 1.5
        b.needs = -takes
        b.from = [x, t.kind === 'fall' ? -0.5 : t.kind === 'bridge' ? b.y - 0.4 : t.y, z]
      }
    } else if (t.kind === 'place') {
      // They grow from the floor up, some time after the wave.
      for (const b of boxes) {
        b.start = t.place.away + t.place.after + (b.y - t.y) * 0.62 + r() * 0.8
        b.needs = -3.4
        b.from = [b.x, b.y - 1.2, b.z]
        b.place = true
      }
    } else if (t.kind === 'loose')
      for (const b of boxes) {
        // They lie around there, but not beside the island.
        let a, d
        do {
          a = r() * PI * 2
          d = 0.5 + r() * 2.6
        } while (!land.tile(Math.floor(t.x + Math.cos(a) * d), Math.floor(t.z + Math.sin(a) * d)) && r() < 0.97)
        b.from = [t.x + Math.cos(a) * d, t.y + Math.min(b.h, b.w, b.d) / 2 + r() * 0.5, t.z + Math.sin(a) * d]
        b.start = away(b.from[0], b.from[2])
        b.needs = 8 + r() * 5
      }
  }
  // The ground only jumps a little when the wave comes by.
  const { looks } = Fl.boxes
  for (const b of list)
    if (!b.needs && !b.group && !b.place && (b.look === looks.grass || b.look === looks.stone) && b.y > -1.2) {
      b.from = [b.x, b.y, b.z]
      b.start = away(b.x, b.z)
      b.needs = 4.5
    }

  // ---- What is there only before: soil where the lakes will be, and things that nobody needs any more ----------------
  const m = Fl.boxes.model(),
    solid = [] // for the light and for feet
  for (const c of land.all) if (c.wet) m.box(c.x + 0.5, -0.7, c.z + 0.5, 1, 0.7, 1, r.pick(['#79b23c', '#86bd45', '#92c94c']), 'grass', { seam: 15 })
  const put = (x, z, angle, draw, y = 0) => m.at({ x, z, y: y + Math.max(0, land.tile(x, z)?.y ?? 0), angle }, draw)
  const tones = [['#c9704c', '#b9603f', '#d8845c'], ['#d9cfc6', '#c8bdb4', '#e6ddd4'], ['#e0b070', '#d19f5e', '#eec285'], ['#7f93c4', '#6d80b0', '#93a7d6']]
  /** A stack of bricks, with some on top that nobody put straight. */
  const stack = (x, z, angle, k, high = 3) =>
    put(x, z, angle, () => {
      m.box(0, 0, 0, 2.1, 0.2, 1.5, C.plank, 'planks')
      for (let j = 0; j < high; j++) for (let i = -1; i <= 1; i++) for (const d of [-0.36, 0.36]) if (j < high - 1 || r() < 0.55) m.box(i * 0.66 + (r() - 0.5) * 0.06, 0.2 + j * 0.42, d, 0.62, 0.4, 0.66, r.pick(tones[k]))
    })
  const stacks = [
    [-7.4, 5.2, 0.4, 0, 4], [-13.8, 5.6, -0.3, 2, 3], [4.2, 6.6, 1, 1, 4], [17.2, 3.4, 0.2, 0, 3], [-8.6, -3.4, 0.8, 3, 4], [12, 12.6, -0.5, 2, 3],
    [-1.6, -1.6, 0.3, 0, 3], [1.6, 13, 0.1, 3, 3], [21, -2.4, 0.5, 2, 4], [-19.6, 2.6, 0.2, 1, 3], [10.4, 3, 0.7, 0, 3], [-13, 12.6, 0.5, 0, 3], [21.6, -11, 0.1, 1, 3],
  ]
  for (const [x, z, a, k, h] of stacks) stack(x, z, a, k, h)
  const cone = (x, z) =>
    put(x, z, 0, () => {
      m.box(0, 0, 0, 0.66, 0.1, 0.66, '#e2503f')
      for (let i = 0; i < 4; i++) m.box(0, 0.1 + i * 0.2, 0, 0.46 - i * 0.1, 0.2, 0.46 - i * 0.1, i & 1 ? '#fff6e6' : '#ff7a3c')
    })
  for (const [x, z] of [[5.6, 2.6], [6.8, 3.1], [15.6, 6], [-6.4, 12.4], [-5.2, 13], [3.4, 11.4], [-14.6, 3.4], [18.4, 8.4], [-9, -10], [-0.6, 5.8], [11, 6.4], [-18.2, -1.4], [0, -5.6], [1.4, -8.8]]) cone(x, z)
  /** Arrows that agree on nothing. */
  const post = (x, z, angle, ways) =>
    put(x, z, angle, () => {
      m.box(0, 0, 0, 0.22, 3.5, 0.22, C.beam)
      ways.forEach(([side, tilt, hex], i) => {
        m.box(side * 0.55, 2.9 - i * 0.62, 0.14, 1.7, 0.46, 0.12, hex, 'planks', { turn: turn(Z, tilt) })
        m.box(side * 1.45, 2.99 - i * 0.62, 0.14, 0.3, 0.28, 0.12, hex, 'planks', { turn: turn(Z, tilt) })
      })
    })
  post(2.2, 8.2, -0.4, [[1, 0.12, '#ff9a72'], [-1, -0.2, '#c9f55c'], [1, -0.3, '#c6a7ff']])
  post(-8.8, 9, -0.2, [[-1, 0.1, '#ffd45c'], [1, 0.25, '#5bb7ff'], [-1, -0.25, '#ff9fbf']])
  post(18.6, 0.6, -0.5, [[-1, -0.1, '#79e2c1'], [1, 0.2, '#ff7a5c']])
  // Two halves of a bridge.
  const half = (x, z, angle, hex) =>
    put(x, z, angle, () => {
      for (let i = 0; i < 7; i++) {
        const y = Math.sin((i / 7) * (PI / 2)) * 2.5
        m.box(i * 0.72, y, 0, 0.74, 0.3, 2, hex[i & 1], 'planks')
        for (const s of [-1, 1]) m.box(i * 0.72, y + 0.3, s * 0.92, 0.16, 0.7, 0.16, C.beam)
        if (i % 3 === 2) for (const s of [-1, 1]) m.box(i * 0.72, 0, s * 0.8, 0.3, y, 0.3, C.beam)
      }
      for (const s of [-1, 1]) m.box(2.2, 2.2, s * 0.92, 5, 0.14, 0.14, C.wood, 'plain', { turn: turn(Z, 0.53) })
    })
  half(4.2, 3.4, -0.1, ['#d9a868', '#cf9a5c'])
  half(15.8, 4.6, PI + 0.16, ['#b9c2d8', '#a4aec6'])
  // Stairs to a door, and nothing behind it.
  put(-7.2, 13.6, -0.5, () => {
    for (let i = 0; i < 8; i++) m.box(i * 0.6 - 2, 0, 0, 0.62, 0.45 + i * 0.45, 1.7, i & 1 ? '#c9b8ad' : '#d9cbc0', 'stone')
    m.box(2.9, 3.6, 0, 0.24, 2.5, 1.7, C.beam)
    m.box(2.86, 3.6, 0, 0.3, 2.2, 1.2, '#e2503f', 'planks')
    m.box(2.68, 4.6, 0.4, 0.14, 0.16, 0.16, '#ffe07c')
    m.box(2.9, 0, 0, 1.4, 3.6, 1.7, '#c9b8ad', 'stone')
  })
  // A wall that was started from both ends, by two who never talked.
  put(12.4, 9.6, 0.06, () => {
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - (j >> 1); i++) m.box(-3.6 + i * 0.84 + (j & 1 ? 0.4 : 0), j * 0.44, 0, 0.82, 0.43, 0.56, r.pick(tones[0]))
  })
  put(17, 11, -0.2, () => {
    for (let j = 0; j < 6; j++) for (let i = 0; i < 4 - (j >> 2); i++) m.box(-1.6 + i * 0.84 + (j & 1 ? 0.4 : 0), j * 0.44, 0, 0.82, 0.43, 0.56, r.pick(tones[3]))
  })
  const scaffold = (x, z, angle, w, h) =>
    put(x, z, angle, () => {
      for (const a of [-1, 1]) for (const b of [-0.7, 0.7]) m.box((a * w) / 2, 0, b, 0.18, h, 0.18, C.beam)
      for (let y = 1.6; y < h; y += 1.8) {
        m.box(0, y, 0, w + 0.4, 0.14, 1.7, C.plank, 'planks')
        m.box(0, y - 0.8, 0.7, w * 1.12, 0.1, 0.1, C.wood, 'plain', { turn: turn(Z, 0.4) })
      }
    })
  scaffold(-19, -3.6, 0.2, 3.4, 5.6)
  scaffold(19.6, -6, PI / 2, 3.6, 4.4)
  scaffold(8.4, 12.6, 0.3, 3, 3.8)
  for (const b of m.list) {
    // It sinks into the ground, and the lake or the meadow is above it.
    b.from = [b.x, b.y, b.z]
    b.start = away(b.x, b.z) - 1
    b.needs = 5
    solid.push({ ...b })
    b.y -= b.look === looks.grass ? 1.9 : 7
  }

  // ---- For the light and for feet: every box where it is at first ------------------------------------------------------
  const before = [...solid]
  for (const b of list) {
    if (b.rigid || b.needs < 0) continue
    before.push(b.needs > 0 ? { ...b, x: b.from[0], y: b.from[1], z: b.from[2] } : b)
  }
  for (const p of parts)
    for (const b of p.boxes) {
      const o = rotate(p.q, [b.x - p.middle[0], b.y - p.middle[1], b.z - p.middle[2]]),
        // What is turned gets the straight box around it.
        [x, y, z] = [[b.w, 0, 0], [0, b.h, 0], [0, 0, b.d]].map((v) => rotate(p.q, v)),
        size = [0, 1, 2].map((i) => Math.abs(x[i]) * 0.86 + Math.abs(y[i]) * 0.86 + Math.abs(z[i]) * 0.86)
      before.push({ ...b, group: 0, x: p.from[0] + o[0], y: p.from[1] + o[1], z: p.from[2] + o[2], w: size[0], h: size[1], d: size[2] })
    }

  const batch = Fl.boxes.batch(kit, m.list, { arc: 0, turns: 0, waits: true })
  /** Between two turns, the short way. */
  const between = (a, b, t) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1,
      q = a.map((v, i) => mix(v, b[i] * s, t)),
      l = Math.hypot(...q) || 1
    return q.map((v) => v / l)
  }
  const still = [0, 0, 0, 1]
  /** Puts the parts to where they are when the wave has come this far. `mill` is how the sails turn when they have their place. */
  function move(R, far, mill, spot) {
    for (const p of parts) {
      const u = clamp((far - p.start) / p.takes),
        e = smooth(0, 1, u),
        lift = Math.sin(u * PI) * p.high
      R.group(p.group, {
        move: [0, 1, 2].map((i) => (p.from[i] - p.middle[i]) * (1 - e) + (i === 1 ? lift : 0)),
        turn: u >= 1 ? still : between(p.q, still, e),
        pivot: p.middle,
      })
      p.u = u
    }
    const u = clamp((far - sails.start) / sails.takes),
      e = smooth(0, 1, u)
    R.group(1, { move: [0, 1, 2].map((i) => (sails.from[i] - spot[i]) * (1 - e) + (i === 1 ? Math.sin(u * PI) * 5 : 0)), turn: between(sails.q, mill, e), pivot: spot })
  }
  return {
    batch, parts, before, move, end: 92,
    /** Where the bricks lie, and their colors. */
    stacks: stacks.map(([x, z, , k]) => ({ x, z, tones: tones[k] })),
    /** Where they cannot agree. */
    fights: [[-1, 4.6], [-12.4, 8.4], [15.4, 9], [-6, -5.4], [23.6, 3.2], [-12.2, 19], [12, 19.4], [-2, -19.4]],
    /** What is being built there, by everybody and in every way. */
    wrecks: parts.filter((_, i) => !(i & 1)).map((p) => ({ x: p.from[0], z: p.from[2] })),
  }
}
