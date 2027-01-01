/**
 * The middle of everything. Before there is a project it is empty: pieces of a ring, and a plus that waits. Then a star
 * lights up there, and on it stands what the visitor wants to build. With every planet that has its problems solved one
 * more sixth of it is done.
 */
Fl.center = (kit, R, room, { sparks }) => {
  const { clamp, ease, turn, spin, mix, smooth, random, unit, TAU } = Fl.math
  const { C } = Fl.shapes
  const r = random(8)
  const SUN = 1, // groups of boxes that move together. 2 to 14 belong to the project.
    PLUS = 15,
    RING = 90
  const BALL = 10,
    FLOOR = 8.8, // how high the plot is over the middle
    BIG = 1.28, // how much bigger the project is than it was drawn
    PART = 12 // how far the clock of the project goes for each sixth
  const Y = [0, 1, 0]

  const model = (draw) => {
    const m = Fl.boxes.model()
    draw(m)
    return m.list
  }
  /** The star. It burns in the shader, so its boxes only give it a shape. */
  const sun = Fl.boxes.batch(kit, model((m) => m.at({ group: SUN }, () => m.solid([-BALL, -BALL, -BALL], [BALL, BALL, BALL], 0.85, (x, y, z) => x * x + y * y + z * z <= BALL * BALL, () => '#ffffff', 'star', { glow: 0.5 }))), { turns: 0 })
  sun.bright = true
  sun.shown = false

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

  /** A ring around it. Its pieces have drifted apart, and close when there is something to go around. */
  const ring = (() => {
    const list = model((m) =>
      m.at({ group: RING }, () => {
        const n = 50,
          far = 14.6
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
      // Some pieces stayed where they belong, others are on their way to nowhere.
      const off = Fl.planet.dice(k, 5),
        far = 1 + (off > 0.45 ? 0.5 * off : 0.06 * off)
      b.from = [b.x * far, b.y + (Fl.planet.dice(k, 9) - 0.5) * (off > 0.45 ? 9 : 1.2), b.z * far]
      b.start = r() * 2
      b.needs = 5
      b.lies = Fl.boxes.lies.space
    }
    return Fl.boxes.batch(kit, list, { turns: 0, arc: 0.2, waits: true })
  })()
  ring.clock = -9

  const volume = Fl.volume(kit, room)
  const state = {
    project: null,
    lit: 0, // how much the star burns
    goal: 0,
    parts: 0, // how many sixths are done
    wanted: 0,
    plus: 1,
    over: 0, // how much somebody points at the plus
    flash: 0,
    since: 0,
    fly: 0,
    lift: 0,
  }

  /** What the visitor wants to build. At first only its plot is there. */
  function make({ name, idea = '', kind, rules = [], own = false }) {
    clear()
    const type = kind ? Fl.works.list.find((w) => w.id === kind) : Fl.works.choose(name, idea),
      work = Fl.works.make(type, name),
      { list, floor } = work,
      high = work.high * BIG
    list.forEach((b, i) => {
      for (const k of ['x', 'y', 'z', 'w', 'h', 'd']) b[k] *= BIG
      b.y += FLOOR
      if (i < floor) {
        b.start = -PART + r() * 7
        b.needs = -3
      } else {
        // From the floor to the roof, one sixth after the other.
        const up = clamp((b.y - FLOOR) / high)
        b.start = (clamp(up ** 0.9 * 0.94 + r() * 0.05, 0, 0.9999) * 6) * PART * 0.97
        b.needs = -2.6
      }
      b.from = [b.x, b.y - b.h * 0.5 - 0.5, b.z]
    })
    // Something round below it, so that it does not stand on fire.
    const base = model((m) => {
      m.disc(0, FLOOR - 0.6, 0, 10.1, 0.61, '#8d86a3', 'stone', { cell: 0.85 })
      m.disc(0, FLOOR - 1.4, 0, 9, 0.82, '#6f698a', 'stone', { cell: 0.85 })
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU
        m.box(Math.sin(a) * 10.15, FLOOR - 0.42, Math.cos(a) * 10.15, 1.2, 0.3, 0.26, i % 2 ? C.lime : '#3d4570', 'flat', { glow: i % 2 ? 0.34 : 0, turn: turn(Y, a) })
      }
    })
    for (const b of base) {
      b.from = [b.x * 0.6, b.y - 2, b.z * 0.6]
      b.start = -PART + r() * 3
      b.needs = -4
    }
    const all = [...base, ...list]
    const batch = Fl.boxes.batch(kit, all, { turns: 0, arc: 0.2, waits: true })
    batch.clock = -PART - 9
    for (let g = 2; g < 15; g++) R.group(g, {})
    state.project = { name, idea, type, rules, own, work, batch, high: FLOOR + high, done: false }
    volume.light([all], work.lamps.map((l) => ({ ...l, x: l.x * BIG, y: l.y * BIG + FLOOR, z: l.z * BIG })), true)
    state.parts = state.wanted = 0
    return state.project
  }
  function clear() {
    state.project?.batch.free()
    state.project = null
    state.lift = state.fly = 0
  }

  /** `t` in seconds. Returns whether the star has just lit up completely. */
  function update(t, dt, { calm, yaw }) {
    const s = state,
      p = s.project
    s.since += dt
    s.lit = calm ? s.goal : ease(s.lit, s.goal, s.goal ? 2.6 : 4, dt)
    if (Math.abs(s.lit - s.goal) < 0.002) s.lit = s.goal
    s.parts = calm ? s.wanted : s.parts < s.wanted ? Math.min(s.wanted, s.parts + dt / 2) : Math.max(s.wanted, s.parts - dt * 3)
    s.flash = Math.max(0, s.flash - dt * 1.5)
    const k = s.lit,
      pops = k * (1 + Math.sin(clamp(k) * Math.PI) * 0.16)
    sun.shown = k > 0.01
    R.group(SUN, { size: pops * (1 + Math.sin(t * 1.3) * 0.006), turn: turn(Y, t * 0.02) })
    ring.clock = mix(-9, 12, smooth(0, 1, k))
    R.group(RING, { turn: spin(turn(unit([1, 0, 0.35]), 0.34), turn(Y, t * 0.1)), size: mix(0.94, 1, k) })

    s.plus = calm ? 1 - s.goal : ease(s.plus, s.goal ? 0 : 1, 7, dt)
    plus.shown = s.plus > 0.01
    R.group(PLUS, {
      move: [0, Math.sin(t * 1.5) * 0.4, 0],
      size: s.plus * (1 + s.over * 0.16),
      // It never turns so far that one could not read it.
      turn: turn(Y, yaw + Math.sin(t * 0.8) * 0.5),
      glow: 1 + s.over * 1.3 + Math.sin(t * 2.6) * 0.3,
    })
    if (p) {
      p.batch.clock = k > 0.55 ? (s.parts > 0 ? s.parts * PART : Math.min(0, mix(-PART, 0, (k - 0.55) / 0.4))) : -PART - 9
      p.done = s.parts >= 6
      if (s.lift) {
        // A rocket flies a round when it is ready.
        const u = clamp((t - s.lift) / 7)
        s.fly = u <= 0 ? 0 : Math.sin(u * Math.PI) ** 1.4 * 15
        if (u > 0 && u < 1 && r() < 0.6) sparks.smoke((r() - 0.5) * 2, FLOOR + 1 + s.fly * 0.2, (r() - 0.5) * 2)
        if (u >= 1) s.lift = s.fly = 0
      }
      if (p.done)
        for (const [g, v] of p.work.moves(t + 0.001, { fly: s.fly })) R.group(g, { ...v, move: v.move?.map((n) => n * BIG), pivot: [v.pivot[0] * BIG, v.pivot[1] * BIG + FLOOR, v.pivot[2] * BIG] })
    }
  }
  const warm = () => smooth(0.1, 0.9, state.lit)
  return {
    state, make, clear, update, volume, FLOOR, BALL,
    /** Everything that stands in the middle, as the renderer wants it. */
    get world() {
      const p = state.project
      return {
        at: [0, 0, 0],
        lamps: warm(),
        wave: [0, 0, 0, 1e6],
        tone: [0, 0, 0, 0],
        air: [0, 0, 0, 1],
        light: p ? volume.tex : R.open,
        mess: p ? volume.tex : R.open,
        batches: [sun, ring, ...(plus.shown ? [plus] : []), ...(p ? [p.batch] : [])],
      }
    },
    get warm() {
      return warm()
    },
  }
}
