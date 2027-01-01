/**
 * What the visitor wants to build has a small world of its own, closest to the sun. At first only its plot is there.
 * With every planet that has its problems solved one more part of it is done, and when all of it is there, Fledgent
 * comes down with its wings.
 */
Fl.project = (kit, R, crews, room, { sparks, phone }) => {
  const { add, clamp, times, turn, mix, smooth, random, rotate, back, TAU } = Fl.math
  const { C, tree } = Fl.shapes
  const r = random(8)
  const FLOOR = 9, // how high the plot is over the middle
    BIG = 1.28, // how much bigger the building is than it was drawn
    PARTS = Fl.plans.length, // one for each planet
    PART = 12, // how far the clock of the building goes for each of them
    CLOUDS = 86
  const Y = [0, 1, 0],
    HEART = [0, FLOOR + 5, 0]

  /** A small earth, because that is where one lives. */
  const plan = {
    id: 'project', seed: 5, face: 0.42, air: '#8ccfff', heart: HEART,
    dig: (x, y) => y > FLOOR - 0.2,
    paint() {
      const soft = Fl.planet.hills(12)
      return (x, y, z, up) => {
        const n = soft(x * 0.17 + 9, y * 0.17, z * 0.17) * 0.72 + soft(x * 0.46, y * 0.46, z * 0.46) * 0.28
        if (up && y > FLOOR - 1.6) return n > 0.5 ? '#8fd45c' : '#79c552'
        if (y < -10) return '#eef6ff'
        return n > 0.6 ? '#8fd45c' : n > 0.53 ? '#63b552' : n > 0.505 ? '#f2dfa6' : n > 0.42 ? '#49b4ff' : n > 0.32 ? '#2f8df0' : '#2674d8'
      }
    },
    draw(t) {
      const { m, r } = t
      // Something round below the plot, with small lights around it.
      m.disc(0, FLOOR - 0.6, 0, 10.1, 0.61, '#8d86a3', 'stone', { cell: 0.85 })
      m.disc(0, FLOOR - 1.4, 0, 9, 0.82, '#6f698a', 'stone', { cell: 0.85 })
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU
        m.box(Math.sin(a) * 10.15, FLOOR - 0.42, Math.cos(a) * 10.15, 1.2, 0.3, 0.26, i % 2 ? C.lime : '#3d4570', 'flat', { glow: i % 2 ? 0.34 : 0, turn: turn(Y, a) })
      }
      t.scatter(22, (pen) => tree(pen, 0, 0, 0, { size: 0.5 + r() * 0.5, kind: r() < 0.5 ? 'pine' : 'round' }), { from: -0.3, to: 0.62 })
      m.at({ group: CLOUDS }, () => {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + r() * 0.5,
            y = (r() - 0.5) * 11 - 1,
            far = 13.6 + r() * 1.1
          m.at({ x: Math.sin(a) * far, y, z: Math.cos(a) * far, angle: a }, () => {
            for (const [x, h, w, s] of [[0, 0, 3.2, 0.7], [0.4, 0.6, 1.9, 0.6], [-1.2, 0.15, 1.5, 0.5]]) m.box(x, h, 0, w, s, 1.1, '#ffffff', 'snow')
          })
        }
      })
      // Three who work for it. When it is done they are glad.
      t.crew.push(
        { at: [-4.6, FLOOR, 7.4], sign: 0, act: 'hammer', look: 1, then: { at: [-4.4, FLOOR, 8.2], act: 'cheer' } },
        { at: [5, FLOOR, 7.2], sign: 1, act: 'hammer', look: -1, then: { at: [4.6, FLOOR, 8], act: 'cheer' } },
        { at: [-1.6, FLOOR, 8.8], sign: 2, act: 'carry', path: [[-6.6, 7], [0.4, 9]], load: C.gold, then: { at: [-1.8, FLOOR, 9], act: 'wave' } },
        { at: [2.4, FLOOR, 8.7], sign: 0, act: 'carry', path: [[7.2, 6.6], [1.8, 8.8]], load: C.coral, then: { at: [1.9, FLOOR, 9], act: 'cheer' } },
      )
    },
  }
  const p = Fl.planet.make(kit, plan, { phone })
  p.batch.clock = 1e6
  const bit = Fl.bit.make({ at: [0, FLOOR, 0], high: 5.4, wings: true, glow: 0.08 })
  const figure = Fl.boxes.batch(kit, (() => {
    const m = Fl.boxes.model()
    bit.draw(m)
    return m.list
  })(), { turns: 0 })

  const state = {
    goal: 0, // whether there is a project
    there: 0, // how much of its world is there
    parts: 0, // how many parts of it are done
    wanted: 0,
    lands: 0, // how far Fledgent has come down
    hop: 0,
    fly: 0,
    lift: 0,
  }
  let now = null // what is built here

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
        // From the floor to the roof, one part after the other.
        const up = clamp((b.y - FLOOR) / high)
        b.start = clamp(up ** 0.9 * 0.94 + r() * 0.05, 0, 0.9999) * PARTS * PART * 0.97
        b.needs = -2.6
      }
      b.from = [b.x, b.y - b.h * 0.5 - 0.5, b.z]
    })
    const batch = Fl.boxes.batch(kit, list, { turns: 0, arc: 0.2, waits: true })
    batch.clock = -PART - 9
    for (let g = 2; g < 15; g++) R.group(g, {})
    now = { name, idea, type, rules, own, work, batch, high: FLOOR + high, done: false }
    world.light.light([p.after, list], work.lamps.map((l) => ({ ...l, x: l.x * BIG, y: l.y * BIG + FLOOR, z: l.z * BIG })), true)
    state.parts = state.wanted = state.there = state.lands = 0
    return now
  }
  function clear() {
    now?.batch.free()
    now = null
    state.goal = state.there = state.lift = state.fly = state.lands = 0
  }

  /** `t` in seconds, `yaw` and `pitch` are from where one looks. */
  function update(t, dt, { calm, yaw, pitch }) {
    const s = state
    if (calm) s.there = s.goal
    else s.there = s.goal ? Math.min(1, s.there + dt * 1.15) : Math.max(0, s.there - dt * 2.4)
    // The more of it is waiting, the faster it is built.
    s.parts = calm ? s.wanted : s.parts < s.wanted ? Math.min(s.wanted, s.parts + dt * Math.max(0.5, (s.wanted - s.parts) * 0.6)) : Math.max(s.wanted, s.parts - dt * 3)
    s.hop = Math.max(0, s.hop - dt * 1.1)
    world.size = world.orbit.size * Math.max(0.001, back(clamp(s.there)))
    R.group(CLOUDS, { turn: turn(Y, t * 0.07) })
    figure.shown = false
    if (!now) return
    now.batch.clock = s.there > 0.7 ? (s.parts > 0 ? s.parts * PART : Math.min(0, mix(-PART, 0, (s.there - 0.7) / 0.3))) : -PART - 9
    now.done = s.parts >= PARTS
    world.people.update(t, dt, now.done ? 1e6 : -1e6, calm)
    if (s.lift) {
      // A rocket flies a round when it is ready.
      const u = clamp((t - s.lift) / 7)
      s.fly = u <= 0 ? 0 : Math.sin(u * Math.PI) ** 1.4 * 15
      if (u > 0 && u < 1 && r() < 0.6) sparks.smoke(...there([(r() - 0.5) * 2, FLOOR + 1 + s.fly * 0.2, (r() - 0.5) * 2]))
      if (u >= 1) s.lift = s.fly = 0
    }
    if (now.done)
      for (const [g, v] of now.work.moves(t + 0.001, { fly: s.fly })) R.group(g, { ...v, move: v.move?.map((n) => n * BIG), pivot: [v.pivot[0] * BIG, v.pivot[1] * BIG + FLOOR, v.pivot[2] * BIG] })

    // Fledgent comes down from the sun and stays above the roof. It makes room for whatever starts there.
    s.lands = calm ? (now.done ? 1 : 0) : clamp(s.lands + (now.done ? dt / 1.5 : -dt * 3))
    if (s.lands <= 0) return
    figure.shown = true
    const k = smooth(0, 1, s.lands),
      away = smooth(0, 3, s.fly),
      look = yaw - world.spin,
      side = rotate(turn(Y, look), [-9 * away, 0, 0]),
      high = now.high - FLOOR + 1.5 + Math.sin(t * 1.3) * 0.3 + Math.sin(clamp(s.hop) * Math.PI) * 1.4
    bit.pose(R, {
      t, yaw: look, lean: clamp(pitch * 0.6, 0, 0.4), size: back(clamp(s.lands * 1.5)),
      move: add([0, mix(high + 16, mix(high, 7 + s.fly * 0.8, away), k), 0], side),
      arms: clamp(1.6 - s.lands * 1.6 + s.hop * 1.4), spread: smooth(0.4, 1, s.lands), flap: Math.sin(t * mix(9, 2.4, k)) * 0.5,
    })
  }
  const there = (v) => add(world.at, rotate(world.turn, times(v, world.size)))

  const live = {
    /** What is built here, or nothing as long as there is no project. */
    get now() {
      return now
    },
    /** What the renderer draws here. */
    get batches() {
      return [p.batch, ...(now ? [now.batch] : []), ...(figure.shown ? [figure] : [])]
    },
    get shown() {
      return state.there > 0.01
    },
    /** The place above the roof, or above the head of Fledgent when it is there. */
    get head() {
      return [0, (now?.high ?? FLOOR) + (state.lands > 0.5 ? 8 : 1.5), 0]
    },
  }
  const world = Object.assign(Object.create(live), p, { state, make, clear, update, FLOOR, people: crews.group(p), light: Fl.volume(kit, room) })
  return world
}
