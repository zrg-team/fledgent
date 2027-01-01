/**
 * The ship of the visitor. It flies where the pointer is, a little behind it like something heavy, and leans into every
 * curve. Sent to a planet it goes there on its own, and its light brings order.
 */
Fl.ship = (kit, R) => {
  const { add, sub, times, cross, unit, dot, clamp, smooth, mix, mix3, ease, turn, spin, rotate, light } = Fl.math
  const { C } = Fl.shapes
  const SHIP = 88,
    SCALE = 0.34,
    DEEP = 30 // how far in front of the eye it flies, and closer when one is close to something
  const batch = (() => {
    const m = Fl.boxes.model(),
      hull = '#f3f0fa',
      shade = '#cfd3e6',
      dark = '#3a4266',
      lime = C.lime
    m.at({ group: SHIP }, () => {
      // Its nose looks along -z, so that one sees it from behind. First the body, from the nose to the tail.
      for (const [z, w, h, y, c] of [[-3.5, 0.5, 0.4, 0.02, lime], [-3, 0.8, 0.6, 0, hull], [-2.4, 1.1, 0.8, 0, hull], [-1.6, 1.4, 1, 0, hull], [-0.6, 1.6, 1.16, 0, hull], [0.5, 1.7, 1.2, 0, hull], [1.5, 1.6, 1.1, 0, shade], [2.3, 1.3, 0.9, 0, dark]])
        m.box(0, y - h / 2, z, w, h, z < -2.2 ? 0.62 : 1.12, c)
      m.box(0, 0.42, 0.9, 0.5, 0.34, 2.6, lime)
      m.box(0, 0.5, -1, 0.94, 0.5, 1.3, '#4fb9e6', 'flat', { glow: 0.1 })
      m.box(0, 0.86, -0.72, 0.7, 0.28, 0.7, '#a6ecff', 'flat', { glow: 0.16 })
      for (const s of [-1, 1]) {
        // Ears, as every Bit has them.
        m.box(s * 0.62, 0.56, 1.5, 0.3, 0.9, 0.7, lime)
        m.box(s * 0.62, 1.4, 1.66, 0.3, 0.3, 0.38, '#f0ffc8', 'flat', { glow: 0.2 })
        // Wings in steps, back at the ends.
        for (const [x, z, w, d, c] of [[1.15, 0.5, 0.9, 2.5, hull], [1.95, 0.9, 0.8, 2, hull], [2.7, 1.3, 0.8, 1.5, shade], [3.4, 1.7, 0.7, 1.1, lime]]) m.box(s * x, -0.3, z, w, 0.24, d, c)
        m.box(s * 2, -0.28, 2.06, 2.2, 0.2, 0.26, lime)
        m.box(s * 3.74, -0.34, 1.5, 0.2, 0.34, 1.9, dark)
        m.box(s * 3.74, -0.16, 0.5, 0.26, 0.26, 0.26, s < 0 ? '#ff8a62' : '#79e2c1', 'flat', { glow: 0.9 })
        // Engines.
        m.box(s * 1.06, -0.62, 1.9, 0.84, 0.84, 1.9, dark)
        m.box(s * 1.06, -0.52, 2.9, 0.62, 0.62, 0.16, '#ffc76a', 'flat', { glow: 0.4 })
      }
    })
    const b = Fl.boxes.batch(kit, m.list, { turns: 0 })
    b.bright = true
    b.shown = false
    return b
  })()

  const state = {
    on: 0,
    goal: 0,
    x: null, // where it is on the screen
    y: 0,
    vx: 0,
    vy: 0,
    at: [0, 0, 0],
    turn: [0, 0, 0, 1],
    heat: 0,
    big: 1, // from close by everything is smaller, and so is the ship
    task: null,
    beam: null,
  }
  const trail = []

  /** A turn that looks in a direction, with the head up. */
  function facing(way, up = [0, 1, 0]) {
    const z = times(unit(way), -1),
      x = unit(cross(up, z)),
      y = cross(z, x),
      t = x[0] + y[1] + z[2]
    if (t > 0) {
      const s = Math.sqrt(t + 1) * 2
      return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]
    }
    if (x[0] > y[1] && x[0] > z[2]) {
      const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2
      return [s / 4, (x[1] + y[0]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]
    }
    if (y[1] > z[2]) {
      const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2
      return [(x[1] + y[0]) / s, s / 4, (y[2] + z[1]) / s, (z[0] - x[2]) / s]
    }
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2
    return [(z[0] + x[2]) / s, (y[2] + z[1]) / s, s / 4, (x[1] - y[0]) / s]
  }
  /** Turns from one direction into another, a bit with each picture. */
  const near = (a, b, k) => {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1,
      q = a.map((v, i) => mix(v, b[i] * s, k)),
      l = Math.hypot(...q)
    return q.map((v) => v / l)
  }

  /**
   * It leaves the pointer and flies to a place. `to()` is where it goes, which may move, and `heart()` what it shines on.
   * `arrive` is called when its light gets there.
   */
  function send(to, heart, { seconds = 1.5, shines = 1.5, size = 1, arrive, back } = {}) {
    state.task = { to, heart, seconds, shines, size, arrive, back, age: 0, from: [...state.at] }
  }
  function drop() {
    state.task = state.beam = null
  }

  /**
   * `ray(x, y)` is the direction from the eye through this point of the screen, `want` where the pointer is, or where it
   * waits without one.
   */
  function update(t, dt, { eye, look, far, ray, want, size, calm }) {
    const s = state
    s.big = clamp((far * 0.44) / DEEP, 0.3, 1)
    s.on = calm ? s.goal : ease(s.on, s.goal, 5, dt)
    if (Math.abs(s.on - s.goal) < 0.004) s.on = s.goal
    batch.shown = s.on > 0.01
    if (!batch.shown) {
      s.x = null
      trail.length = 0
      return
    }
    const before = s.at
    // Where it is on the screen: like something on a soft spring, and a little below the pointer.
    const [gx, gy] = [want[0], want[1] + size[1] * 0.055]
    if (s.x == null) [s.x, s.y, s.vx, s.vy] = [gx, gy + size[1] * 0.3, 0, 0]
    const steps = Math.max(1, Math.ceil(dt / 0.009))
    for (let i = 0; i < steps; i++) {
      const h = dt / steps
      s.vx += ((gx - s.x) * 62 - s.vx * 13) * h
      s.vy += ((gy - s.y) * 62 - s.vy * 13) * h
      s.x += s.vx * h
      s.y += s.vy * h
    }
    const d = ray(s.x, s.y),
      home = add(eye, times(d, (DEEP * s.big) / Math.max(0.3, dot(d, look)))),
      wide = s.vx / size[1],
      high = s.vy / size[1]
    const side = unit(cross(look, [0, 1, 0])),
      // It looks at the middle of the picture a little, and never straight away from the eye: then one sees its back.
      aside = (s.x / size[0] - 0.5) * -0.7
    let way = facing(add(d, add(times(side, clamp(wide * 0.34 + aside, -0.8, 0.8)), [0, clamp(-high * 0.3, -0.5, 0.5), 0])))
    way = spin(way, spin(turn([1, 0, 0], 0.46), turn([0, 0, 1], clamp(-wide * 0.62 - aside * 0.5, -1.15, 1.15) + Math.sin(t * 1.7) * 0.05)))
    let heat = clamp(Math.hypot(wide, high) * 0.7)
    s.beam = null
    const k = s.task
    if (k) {
      k.age += dt
      const to = k.to(),
        heart = k.heart()
      if (k.age < k.seconds) {
        // Away from the pointer and there in one curve.
        const u = clamp(k.age / k.seconds),
          e = u * u * (3 - 2 * u),
          mid = add(mix3(home, to, 0.5), [0, 7 * k.size, 0]),
          at = (e) => add(add(times(home, (1 - e) ** 2), times(mid, 2 * e * (1 - e))), times(to, e * e)),
          p = at(e),
          next = at(Math.min(1, e + 0.03))
        s.at = p
        if (e < 0.96) way = facing(sub(next, p))
        heat = 1
      } else {
        // Around the place, with its light on the heart of the planet.
        const since = k.age - k.seconds,
          a = since * 1.1
        s.at = add(to, times([Math.sin(a) * 1.6, Math.sin(since * 2.3) * 0.5, (1 - Math.cos(a)) * 1.6], k.size))
        way = facing(add(sub(heart, s.at), [0, 2.4 * k.size, 0]))
        heat = 0.3
        if (since < k.shines) {
          s.beam = { from: s.at, to: heart, size: k.size, much: smooth(0, 0.16, since) * (1 - smooth(k.shines - 0.35, k.shines, since)), since }
          if (!k.met && since > 0.16) {
            k.met = true
            k.arrive?.()
          }
        } else if (since > k.shines + 0.1) {
          // Home again: on the screen it starts where it is now.
          s.task = null
          s.home = { from: [...s.at], age: 0 }
          k.back?.()
        }
      }
    } else if (s.home) {
      s.home.age += dt
      const u = clamp(s.home.age / 0.9),
        e = smooth(0, 1, u)
      s.at = mix3(s.home.from, home, e)
      if (u < 0.8) way = facing(sub(home, s.home.from))
      heat = 1 - u
      if (u >= 1) s.home = null
    } else s.at = home
    s.turn = near(s.turn, way, 1 - Math.exp(-14 * (dt || 1)))
    s.heat = ease(s.heat, heat, 9, dt)
    R.group(SHIP, { move: s.at, size: SCALE * s.on * s.big * (k || s.home ? 1.25 : 1), turn: s.turn, glow: 1 + s.heat })
    // The line behind it.
    if (dt && Math.hypot(...sub(s.at, before)) > 0.02) trail.unshift({ at: add(s.at, rotate(s.turn, times([0, -0.06, 1.05], s.big))), age: 0 })
    for (const p of trail) p.age += dt
    while (trail.length > 30 || trail.at(-1)?.age > 0.6) trail.pop()
  }

  function draw(sparks, t) {
    const s = state
    if (!batch.shown) return
    const size = SCALE * s.on * s.big
    trail.forEach((p, i) => {
      const k = (1 - p.age / 0.6) * (1 - i / 32) * s.on,
        w = 0.17 * k * s.big
      if (w > 0.01) sparks.box(p.at[0], p.at[1], p.at[2], w, w, w, i & 1 ? '#d1fe69' : '#79e2c1', { glow: 0.75 * k })
    })
    for (const x of [-1.06, 1.06])
      for (let i = 0; i < 4; i++) {
        const o = rotate(s.turn, times([x, -0.2, 3.15 + i * (0.5 + s.heat * 0.7)], size)),
          w = size * (0.5 - i * 0.11) * (0.8 + Math.sin(t * 50 + i * 2 + x) * 0.2)
        sparks.box(s.at[0] + o[0], s.at[1] + o[1], s.at[2] + o[2], w, w, w * (1.4 + s.heat), i ? '#ff9c42' : '#ffe3a0', { glow: 0.34 + s.heat * 0.5, turn: s.turn })
      }
    const b = s.beam
    if (!b) return
    // Its light: three threads around each other, and squares that run along them.
    const way = sub(b.to, b.from),
      long = Math.hypot(...way),
      side = unit(cross(way, [0.2, 1, 0.1])),
      up = unit(cross(side, way)),
      n = Math.ceil(long / (0.7 * b.size)),
      reach = clamp(b.since / 0.16)
    for (let i = 1; i < n; i++) {
      const u = i / n
      if (u > reach) break
      for (let j = 0; j < 3; j++) {
        const a = u * 9 - t * 15 + (j * Math.PI * 2) / 3,
          w = (0.25 + 0.75 * u) * 0.62 * b.much * b.size,
          p = add(add(b.from, times(way, u)), add(times(side, Math.cos(a) * w), times(up, Math.sin(a) * w))),
          q = 0.3 * b.much * b.size
        sparks.box(p[0], p[1], p[2], q, q, q, ['#d1fe69', '#ffffff', '#79e2c1'][j], { glow: 0.9 })
      }
    }
  }
  return {
    batch, state, update, draw, send, drop,
    /** Light around it. */
    halos() {
      const s = state
      if (!batch.shown) return []
      const tail = add(s.at, rotate(s.turn, times([0, -0.06, 1.1], s.big))),
        list = [{ at: tail, size: (1.1 + s.heat * 1.3) * s.on * s.big, color: light('#ffb45c', (0.22 + s.heat * 0.5) * s.on), kind: 2 }]
      if (s.beam) list.push({ at: s.beam.to, size: (7 + Math.sin(s.beam.since * 20)) * s.beam.size, color: light('#d1fe69', 1.5 * s.beam.much), kind: 2 }, { at: s.beam.from, size: 2.6 * s.beam.size, color: light('#eaffb8', 1 * s.beam.much), kind: 2 })
      return list
    },
  }
}
