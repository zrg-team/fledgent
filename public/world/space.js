/**
 * What is between the planets: their ways around the project, a belt of stones, a comet now and then, and dust that
 * shows how fast one flies. Before there is a project only a few pieces of the ways are left.
 */
Fl.space = (kit, R, places, { phone }) => {
  const { add, sub, times, cross, unit, dot, clamp, smooth, turn, spin, random, mix, ease, TAU } = Fl.math
  const r = random(21)
  const BELT = 91
  const Y = [0, 1, 0]

  /** Turned so that the long side follows this way. */
  const facing = (way) => spin(turn(Y, Math.atan2(way[0], way[2])), turn([1, 0, 0], -Math.asin(clamp(way[1], -1, 1))))

  /** The circle on which a planet goes around the middle. `p(a)` is the place at this angle away from where it is now. */
  const circles = places.map((p) => {
    const far = Math.hypot(...p),
      out = unit(p),
      along = unit(cross(Y, out)),
      up = cross(out, along)
    return { far, out, along, up, at: (a) => add(times(out, far * Math.cos(a)), times(along, far * Math.sin(a))) }
  })
  const STEP = phone ? 4.4 : 3.2
  /** Dashes along a circle. They light up from the planet on, in both directions. */
  function dashes(c, draw) {
    const m = Fl.boxes.model(),
      n = Math.round((c.far * TAU) / STEP)
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU,
        d = a > Math.PI ? TAU - a : a
      // Nothing goes through the planet itself.
      if (d * c.far < 15) continue
      const at = c.at(a),
        way = unit(add(times(c.along, Math.cos(a)), times(c.out, -Math.sin(a)))),
        q = facing(way)
      const b = draw(m, at, i)
      if (!b) continue
      b.turn = q
      b.from = at
      b.start = d * c.far
      b.needs = -6
    }
    return m.list
  }
  const ways = circles.map((c) => {
    const dim = dashes(c, (m, [x, y, z]) => m.box(x, y - 0.11, z, 0.22, 0.22, 1.5, '#8fa6ff', 'flat', { glow: 0.3 })),
      bright = dashes(c, (m, [x, y, z]) => m.box(x, y - 0.17, z, 0.34, 0.34, 1.9, '#d1fe69', 'flat', { glow: 0.5 }))
    const [a, b] = [dim, bright].map((list) => Fl.boxes.batch(kit, list, { tile: 46, turns: 0, waits: true }))
    a.clock = b.clock = -9
    // What is right in front of the camera would only be a wall.
    a.room = b.room = 26
    return { dim: a, bright: b, far: c.far * Math.PI + 12 }
  })
  /** What is left of them as long as nothing holds them together. */
  const lost = (() => {
    const m = Fl.boxes.model()
    circles.forEach((c, k) => {
      const n = Math.round((c.far * TAU) / 5.4)
      for (let i = 0; i < n; i++) {
        if (Fl.planet.dice(i, k) > 0.3) continue
        const at = c.at((i / n) * TAU).map((v, j) => v + (Fl.planet.dice(i + 9, k + j) - 0.5) * 3.4)
        if (Math.hypot(...sub(at, places[k])) < 16) continue
        m.box(at[0], at[1], at[2], 0.2, 0.2, 1.1, '#6674a8', 'flat', { glow: 0.16, turn: turn([r(), r(), r()], r() * 3) })
      }
    })
    const b = Fl.boxes.batch(kit, m.list, { tile: 46, turns: 0 })
    b.room = 26
    return b
  })()

  /** Stones, all around. Some of them have a light, because somebody builds there as well. */
  const belt = (() => {
    const m = Fl.boxes.model(),
      tones = ['#4b4a78', '#5c5688', '#6a5f92', '#3f4470', '#756b9c']
    m.at({ group: BELT }, () => {
      const n = phone ? 190 : 380
      for (let i = 0; i < n; i++) {
        const a = r() * TAU,
          far = 107 + (r() + r() - 1) * 11,
          y = (r() + r() - 1) * 2.8,
          x = Math.sin(a) * far,
          z = Math.cos(a) * far
        if (i % 7) {
          const s = 0.26 + r() ** 2 * 0.7
          m.box(x, y, z, s * (0.8 + r() * 0.7), s, s * (0.8 + r() * 0.6), r.pick(tones), 'rock', { turn: turn([r() - 0.5, r() - 0.5, r() - 0.5], r() * 6) })
          continue
        }
        // The big ones are out of cubes, like everything here, and have dents.
        const s = 1.5 + r() * 1.7,
          soft = Fl.planet.hills(i),
          dent = [r() - 0.5, r() - 0.3, r() - 0.5].map((v) => v * 2.2 * s)
        m.at({ x, y, z, angle: r() * TAU }, () => {
          m.solid(
            [-s * 1.5, -s, -s * 1.2], [s * 1.5, s, s * 1.2], phone ? 1.1 : 0.72,
            (a, b, c) => (a / 1.35) ** 2 + (b * 1.15) ** 2 + (c / 1.05) ** 2 < (s * (0.72 + 0.5 * soft(a * 0.7, b * 0.7, c * 0.7))) ** 2 && Math.hypot(a - dent[0], b - dent[1], c - dent[2]) > s * 0.62,
            (a, b, c, up) => (up ? '#8479ad' : tones[Math.floor(soft(a * 1.3 + 4, b * 1.3, c * 1.3) * 4.99)]),
            'rock',
          )
          if (r() < 0.5) {
            m.box(0, s * 0.7, 0, 0.12, 1.1, 0.12, '#cfd3e6')
            m.box(0, s * 0.7 + 1.1, 0, 0.4, 0.4, 0.4, r.pick(['#ffd45c', '#79e2c1', '#ff9a72', '#c9f55c']), 'flat', { glow: 0.85 })
          }
        })
      }
    })
    const b = Fl.boxes.batch(kit, m.list, { turns: 0 })
    b.room = 44
    return b
  })()

  // Dust stays where it is, and the camera flies through it. What is behind it comes in again at the front.
  const DUST = phone ? 70 : 150,
    WIDE = 90
  const dust = Array.from({ length: DUST }, () => [r() * WIDE, r() * WIDE, r() * WIDE, 0.6 + r() * 0.8])
  let eye = null,
    speed = [0, 0, 0]
  function moveDust(sparks, to, at, dt) {
    if (eye && dt) {
      const v = times(sub(to, eye), 1 / dt)
      speed = speed.map((s, i) => ease(s, v[i], 12, dt))
    }
    eye = [...to]
    const fast = Math.hypot(...speed),
      long = Math.min(9, fast * 0.045),
      k = smooth(8, 70, fast)
    if (k < 0.02) return
    const q = facing(unit(speed)),
      look = unit(sub(at, to))
    for (const d of dust) {
      const p = [0, 1, 2].map((i) => {
        const v = (((d[i] - to[i]) % WIDE) + WIDE) % WIDE
        return to[i] + v - WIDE / 2
      })
      const o = sub(p, to)
      // Only what is in front, and not right at the lens.
      if (dot(o, look) < 7) continue
      const s = 0.09 * d[3]
      sparks.box(p[0], p[1], p[2], s, s, s + long * d[3], '#dfe8ff', { glow: 0.55 * k, turn: q })
    }
  }

  // A comet crosses the sky behind everything, always there where one looks.
  const comet = { start: 7, from: null, way: null }
  /** From one place of the picture to another one, far behind the system: right and up, from -1 to 1. */
  function aim(to, at, [x1, y1], [x2, y2]) {
    const ahead = unit(sub(at, to)),
      right = unit(cross(ahead, Y)),
      up = cross(right, ahead),
      far = Math.hypot(...sub(at, to)) + 170,
      high = far * 0.27,
      place = (x, y) => add(add(to, times(ahead, far)), add(times(right, x * high * 1.6), times(up, y * high)))
    comet.from = place(x1, y1)
    comet.way = sub(place(x2, y2), comet.from)
  }
  function moveComet(sparks, t, to, at) {
    const u = (t - comet.start) / 4.6
    if (u > 1) {
      comet.start = t + 8 + r() * 9
      comet.from = null
    }
    // From close to a planet it would only be some squares that fly past.
    const k = smooth(0, 0.12, u) * smooth(1, 0.86, u) * smooth(130, 170, Math.hypot(...sub(to, at)))
    if (u < 0 || k < 0.01) return
    if (!comet.from) {
      const y = 0.55 + r() * 0.6
      aim(to, at, [-0.5 + r() * 0.5, y + 0.3], [1.15, y - 0.5 - r() * 0.4])
    }
    const head = add(comet.from, times(comet.way, u)),
      back = unit(comet.way),
      q = facing(back),
      side = unit(cross(Y, back))
    sparks.box(...head, 3.1 * k, 3.1 * k, 3.1 * k, '#ffffff', { glow: 1, turn: spin(q, turn([1, 0.4, 0.2], t * 3)) })
    // Long pieces that lie along its way, so that the tail is one line with a frayed end.
    for (let i = 0; i < 44; i++) {
      const w = i / 44,
        s = (2.1 * (1 - w) ** 1.5 + 0.16) * k,
        p = sub(head, times(back, 2 + i * 1.5 + w * w * 22)),
        o = Math.sin(i * 2.4 + t * 2) * w * 2.6
      sparks.box(p[0] + side[0] * o, p[1] + Math.cos(i * 1.7 + t * 2.6) * w * 2.6, p[2] + side[2] * o, s, s, 2.4 + s * 1.6, i < 5 ? '#f2fbff' : i % 4 ? '#8fcbff' : '#d1fe69', { glow: (1 - w) * 0.95, turn: q })
    }
  }

  let last = { to: [0, 109, 245], at: [0, 0, 0] }
  /** `lit` is how much the project shines, and `solved` how far each way is lit, from 0 to 1. */
  function update(t, dt, { lit, solved, sparks, eye: to, at, calm }) {
    R.group(BELT, { turn: turn([0.04, 1, 0.02], t * 0.006) })
    ways.forEach((w, i) => {
      w.dim.clock = mix(-9, w.far, smooth(0, 1, lit))
      w.dim.shown = lit > 0.01 && solved[i] < 1
      w.bright.clock = mix(-9, w.far, smooth(0, 1, solved[i]))
      w.bright.shown = solved[i] > 0.001
    })
    lost.shown = lit < 0.5
    if (calm) return
    moveComet(sparks, t, to, at)
    moveDust(sparks, to, at, dt)
    last = { to, at }
  }
  return {
    circles, update,
    /** Somebody wants to see the comet now, from the left side of the picture to the middle of it. */
    call(t, from = [-1.1, 0.92], to = [0.42, 0.2]) {
      comet.start = t
      aim(last.to, last.at, from, to)
    },
    get batches() {
      return [belt, ...(lost.shown ? [lost] : []), ...ways.flatMap((w) => [w.dim, w.bright])]
    },
    /** A jump of the camera is no flight. */
    rest: () => ((eye = null), (speed = [0, 0, 0])),
  }
}
