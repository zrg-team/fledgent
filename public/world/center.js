/**
 * The middle of everything: the sun. Before there is a project it burns for nobody, and a plus above it waits. Then it
 * lights up, and Fledgent stands on it with all harnesses around. From there it helps on every planet, and for each one
 * that has its problems solved it gets a feather, until its wings are complete.
 */
Fl.center = (kit, R) => {
  const { clamp, ease, turn, spin, rotate, times, mix, smooth, random, unit, back, TAU } = Fl.math
  const { C } = Fl.shapes
  const r = random(8)
  const SUN = 1, // groups of boxes that move together. 2 to 14 belong to the project.
    PLUS = 15,
    RING = 90,
    NAME = 93,
    WINGS = [94, 95]
  const BALL = 10,
    FLOOR = 8.8, // how high one stands over the middle
    HIGH = 16.4, // where the plus floats
    FEET = FLOOR + 3.9, // where Fledgent floats, so that one can read its name below
    TALL = 13, // how high it is
    PART = 4 // how far the clock of the wings goes for each planet
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1]

  const model = (draw) => {
    const m = Fl.boxes.model()
    draw(m)
    return m.list
  }
  /** The sun. It burns in the shader, so its boxes only give it a shape. */
  const sun = Fl.boxes.batch(kit, model((m) => m.at({ group: SUN }, () => m.solid([-10.2, -10.2, -10.2], [10.2, 10.2, 10.2], 0.6, (x, y, z) => x * x + y * y + z * z <= BALL * BALL, () => '#ffffff', 'star', { glow: 0.5 }))), { turns: 0 })
  sun.bright = true

  /** The plus that waits for a project. */
  const plus = Fl.boxes.batch(
    kit,
    model((m) =>
      m.at({ group: PLUS }, () => {
        const tones = [C.lime, '#bdeb52', '#d8ff7c']
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.abs(i) < 1 || Math.abs(j) < 1) m.box(i * 1.72, j * 1.72 - 0.86, 0, 1.69, 1.69, 1.72, tones[(i + j + 6) % 3], 'plain', { glow: 0.22 })
      }),
    ),
    { turns: 0 },
  )

  /** A ring around it, as soon as there is something to go around. */
  const ring = (() => {
    const list = model((m) =>
      m.at({ group: RING }, () => {
        const n = 50,
          far = 12.9
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU,
            q = turn(Y, a),
            big = i % 10 === 0
          const put = (w, h, d, y, out, hex, look, more) => m.box(Math.sin(a) * (far + out), y - h / 2, Math.cos(a) * (far + out), w, h, d, hex, look, { turn: q, ...more })
          put(1.76, 0.8, 1.7, 0, 0, i & 1 ? '#56628f' : '#4a557f', 'plain')
          put(1.2, 0.16, 0.5, 0.42, 0, i % 3 ? '#9fb6ff' : C.lime, 'flat', { glow: 0.34 })
          if (big) {
            put(2.1, 1.5, 2.3, 0, 0.1, '#6b78a8', 'plain')
            put(0.9, 0.5, 0.2, 0, 1.3, C.warm, 'flat', { glow: 0.5 })
          }
        }
      }),
    )
    for (const b of list) {
      const a = Math.atan2(b.x, b.z),
        k = Math.floor((a / TAU) * 11 + 40)
      // The pieces come from all around.
      const off = Fl.planet.dice(k, 5),
        far = 1.06 + 0.3 * off
      b.from = [b.x * far, b.y + (Fl.planet.dice(k, 9) - 0.5) * 9, b.z * far]
      b.start = r() * 3
      b.needs = -5
    }
    return Fl.boxes.batch(kit, list, { turns: 0, arc: 0.2, waits: true })
  })()

  // ---- Fledgent ------------------------------------------------------------------------------------------------------
  const bit = Fl.bit.make({ at: [0, FEET, 0], high: TALL, glow: 0.08 })
  /** What it stands on, its name in front of it, and itself. All of it comes when the sun lights up. */
  const stand = (() => {
    const base = model((m) => {
      m.disc(0, FLOOR - 0.6, 0, 10.1, 0.61, '#3b4570', 'stone', { cell: 0.85 })
      m.disc(0, FLOOR - 1.4, 0, 9, 0.82, '#2b3357', 'stone', { cell: 0.85 })
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU
        m.box(Math.sin(a) * 10.15, FLOOR - 0.42, Math.cos(a) * 10.15, 1.2, 0.3, 0.26, i % 2 ? C.lime : '#3d4570', 'flat', { glow: i % 2 ? 0.34 : 0, turn: turn(Y, a) })
      }
    })
    for (const b of base) {
      b.from = [b.x * 0.6, b.y - 2, b.z * 0.6]
      b.start = -7 + r() * 3
      b.needs = -4
    }
    const text = 'FLEDGENT',
      size = 0.46,
      wide = Fl.letters.dots(text).width * size,
      word = model((m) =>
        m.at({ group: NAME, y: FLOOR - 1, z: 10.9 }, () => {
          // A dark sign, because behind it there is the brightest thing of all.
          const w = wide + 2.4,
            h = size * 7 + 1.5
          m.box(0, 0, -0.1, w, h, 0.7, '#0c1524', 'flat')
          for (const y of [-0.34, h]) m.box(0, y, -0.1, w + 0.34, 0.34, 0.9, C.lime, 'flat', { glow: 0.16 })
          for (const s of [-1, 1]) m.box((s * (w + 0.34)) / 2, -0.34, -0.1, 0.34, h + 0.68, 0.9, C.lime, 'flat', { glow: 0.16 })
          // Bricks with a side, like the big words on the page.
          for (const [x, y, z, color, glow] of [[0.12, -0.12, 0.34, '#4f7a2c', 0], [0, 0, 0.56, C.lime, 0.14]]) Fl.letters.write(m, text, { x, y: 0.76 + y, z, size, deep: 0.3, color, glow })
        }),
      )
    for (const b of word) {
      // One letter after the other, from above.
      const k = Math.floor(((b.x + wide / 2) / (wide + size)) * text.length)
      b.from = [b.x * 1.3, b.y + 7, b.z + 5]
      b.start = -1 + k * 0.7
      b.needs = -3.4
    }
    return Fl.boxes.batch(kit, [...base, ...word, ...model((m) => bit.draw(m))], { turns: 0, arc: 0.2, waits: true })
  })()
  /** The wings. Every planet has one feather of them: the first a left one, the second the right one beside it, and so on. */
  const S = TALL / 91,
    SHOULDER = [29 * S, 43 * S]
  const wings = (() => {
    const list = []
    for (const [w, side] of [-1, 1].entries()) {
      const m = Fl.boxes.model()
      m.at({ y: FEET, s: S, group: WINGS[w] }, () =>
        Fl.bit.feathers(Fl.bit.pencil(m, 0.1), side, (k, draw) => {
          const from = m.list.length
          draw()
          for (const b of m.list.slice(from)) {
            // It grows from the shoulder outwards.
            b.start = (k * 2 + w + clamp((Math.abs(b.x) / S - 29) / 95) * 0.6) * PART
            b.needs = -PART * 0.4
            b.from = [side * 24 * S, b.y, b.z]
          }
        }),
      )
      list.push(...m.list)
    }
    return Fl.boxes.batch(kit, list, { turns: 0, arc: 0, waits: true })
  })()
  ring.clock = stand.clock = wings.clock = -9

  const state = {
    lit: 0, // how much the star burns
    goal: 0,
    parts: 0, // how many feathers there are
    wanted: 0,
    plus: 1,
    over: 0, // how much somebody points at the plus
    flash: 0,
    hop: 0, // how glad it is right now
    here: 1, // how much of it is there, and not at a planet
  }

  /** The five places on the ring, a bit above it. Whoever works for the project has one of them. */
  const seats = Array.from({ length: 5 }, () => [0, 0, 0])
  /**
   * `t` in seconds. `yaw` and `pitch` are from where one looks. `near` is how close one is to a planet: then Fledgent is
   * there and not here, and its name leaves the picture to the planet.
   */
  function update(t, dt, { calm, yaw, pitch, near = 0 }) {
    const s = state
    s.lit = calm ? s.goal : ease(s.lit, s.goal, s.goal ? 2.6 : 4, dt)
    if (Math.abs(s.lit - s.goal) < 0.002) s.lit = s.goal
    // The more of them are waiting, the faster they come.
    s.parts = calm ? s.wanted : s.parts < s.wanted ? Math.min(s.wanted, s.parts + dt * Math.max(1, (s.wanted - s.parts) * 0.9)) : Math.max(s.wanted, s.parts - dt * 3)
    s.flash = Math.max(0, s.flash - dt * 1.5)
    s.hop = Math.max(0, s.hop - dt * 1.1)
    const k = s.lit,
      pops = mix(0.94, 1, k) * (1 + Math.sin(clamp(k) * Math.PI) * 0.14)
    R.group(SUN, { size: pops * (1 + Math.sin(t * 1.3) * 0.006), turn: spin(turn(Z, 0.12), turn(Y, t * 0.05)) })
    ring.clock = stand.clock = mix(-9, 12, smooth(0, 1, k))
    const way = spin(turn(unit([1, 0, 0.35]), 0.34), turn(Y, t * 0.1))
    R.group(RING, { turn: way, size: mix(0.94, 1, k) })
    seats.forEach((_, i) => {
      const a = (i / 5) * TAU,
        at = rotate(way, [Math.sin(a) * 13, 0, Math.cos(a) * 13])
      seats[i] = times([at[0], at[1] + 2.9 + Math.sin(t * 1.6 + i * 1.9) * 0.2, at[2]], Fl.orbits.SUN)
    })

    s.plus = calm ? 1 - s.goal : ease(s.plus, s.goal ? 0 : 1, 7, dt)
    plus.shown = s.plus > 0.01
    R.group(PLUS, {
      move: [0, HIGH + Math.sin(t * 1.5) * 0.5, 0],
      size: s.plus * (1 + s.over * 0.16),
      // It never turns so far that one could not read it.
      turn: turn(Y, yaw + Math.sin(t * 0.8) * 0.5),
      glow: 1 + s.over * 1.3 + Math.sin(t * 2.6) * 0.3,
    })

    s.here = 1 - near
    stand.shown = k > 0.02
    wings.shown = k > 0.9 && s.parts > 0 && near < 1
    wings.clock = s.parts * PART
    if (!stand.shown) return
    // Its name and itself look at whoever watches, from wherever that is.
    const there = smooth(0.5, 0.92, k),
      size = there <= 0 ? 0 : back(there) * s.here,
      full = s.parts / Fl.plans.length,
      floats = Math.sin(t * 1.3) * 0.3 + Math.sin(clamp(s.hop) * Math.PI) * 1.5,
      lean = clamp(pitch * 0.5, 0, 0.3),
      look = turn(Y, yaw),
      face = spin(look, turn(X, -lean))
    R.group(NAME, { turn: look, size: s.here, pivot: [0, FLOOR, 0] })
    bit.pose(R, { t, yaw, lean, size, move: [0, floats, 0], arms: clamp(s.hop * 1.6) })
    for (const [w, side] of [-1, 1].entries()) {
      // The more feathers it has, the wider they beat.
      const beat = Math.sin(t * (2.2 + s.hop * 9)) * (0.12 + full * 0.14 + s.hop * 0.3),
        joint = [side * SHOULDER[0], SHOULDER[1], 0],
        to = rotate(face, times(joint, size))
      R.group(WINGS[w], {
        pivot: [joint[0], FEET + joint[1], 0],
        turn: spin(face, spin(turn(Y, side * (0.16 + beat * 0.6)), turn(Z, side * beat * 0.5))),
        size,
        move: [to[0] - joint[0], to[1] - joint[1] + floats, to[2]],
      })
    }
  }
  const warm = () => smooth(0.1, 0.9, state.lit)
  return {
    state, seats, update, FLOOR, BALL, TALL, FEET,
    /** Where the plus is in the world. */
    plus: [0, HIGH * Fl.orbits.SUN, 0],
    /** Where Fledgent is, and the place above its head. */
    heart: [0, (FEET + TALL * 0.45) * Fl.orbits.SUN, 0],
    head: [0, (FEET + TALL + 0.8) * Fl.orbits.SUN, 0],
    /** Everything that stands in the middle, as the renderer wants it. */
    get world() {
      return {
        at: [0, 0, 0],
        lamps: warm(),
        wave: [0, 0, 0, 1e6],
        tone: [0, 0, 0, 0],
        air: [0, 0, 0, 1],
        batches: [sun, ring, ...(plus.shown ? [plus] : []), ...(stand.shown ? [stand] : []), ...(wings.shown ? [wings] : [])],
      }
    },
    get warm() {
      return warm()
    },
  }
}
