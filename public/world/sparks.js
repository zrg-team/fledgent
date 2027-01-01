/** Everything small that flies: smoke, confetti, fireworks, rings of light and the squares on the wires. */
Fl.sparks = (kit, most = 5200) => {
  const { random, turn, rotate, mix, clamp, TAU } = Fl.math
  const stream = Fl.boxes.stream(kit, most),
    r = random(77)
  let live = []
  const box = (x, y, z, w, h, d, hex, more) => stream.box(x, y, z, w, h, d, hex, more?.look ?? 12, more?.glow ?? 0, more?.shine ?? 0.4, more?.turn)

  function burst(x, y, z, colors, { count = 60, speed = 9, up = 0, size = 0.24, life = 1.5, glow = 0.7, fall = 7, drag = 1.6 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = r() * TAU,
        b = Math.acos(2 * r() - 1),
        v = speed * (0.55 + r() * 0.6)
      live.push({
        x, y, z,
        vx: Math.sin(b) * Math.cos(a) * v, vy: Math.cos(b) * v + up, vz: Math.sin(b) * Math.sin(a) * v,
        hex: colors[Math.floor(r() * colors.length)], size: size * (0.7 + r() * 0.7), age: 0, life: life * (0.7 + r() * 0.6), glow, fall, drag, spin: r() * 6,
      })
    }
    if (live.length > 1700) live = live.slice(-1700)
  }
  /** A rocket that flies from one place to another and opens there. */
  function firework(from, to, colors, { seconds = 0.9, big = 1 } = {}) {
    live.push({ x: from[0], y: from[1], z: from[2], vx: (to[0] - from[0]) / seconds, vy: (to[1] - from[1]) / seconds, vz: (to[2] - from[2]) / seconds, hex: '#fff2c4', size: 0.4 * big, age: 0, life: seconds, glow: 1, fall: 0, drag: 0, spin: 0, trail: true, then: colors, big })
  }
  /** A ring of light that runs outwards, flat like the ways of the planets. */
  const rings = []
  function ring(at, { far = 90, seconds = 1.5, colors = ['#ffd98a', '#ffffff', '#d1fe69'], size = 0.9, tilt = [0, 0, 0, 1] } = {}) {
    rings.push({ at, far, seconds, colors, size, tilt, age: 0 })
  }
  const puffs = []
  function smoke(x, y, z) {
    puffs.push({ x: x + (r() - 0.5) * 0.2, y, z: z + (r() - 0.5) * 0.2, age: 0, life: 2.6 + r() * 1.4, s: 0.14 + r() * 0.14, dx: 0.3 + r() * 0.4, spin: r() * 3 })
  }

  function update(dt, t) {
    const next = []
    for (const p of live) {
      p.age += dt
      if (p.age >= p.life) {
        if (p.then) burst(p.x, p.y, p.z, p.then, { count: 90, speed: 17 * p.big, life: 1.7, size: 0.5 * p.big, fall: 1.4 * p.big, drag: 1.5, glow: 0.9 })
        continue
      }
      const k = Math.exp(-p.drag * dt)
      p.vx *= k
      p.vz *= k
      p.vy = p.vy * k - p.fall * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      next.push(p)
      const left = 1 - p.age / p.life,
        s = p.size * clamp(left * 2.2)
      box(p.x, p.y, p.z, s, s, s, p.hex, { glow: p.glow * clamp(left * 1.6), turn: p.spin ? turn([0.3, 1, 0.5], p.age * p.spin) : undefined })
      if (p.trail) for (let i = 1; i < 5; i++) box(p.x - p.vx * i * 0.016, p.y - p.vy * i * 0.016, p.z - p.vz * i * 0.016, s * (1 - i * 0.17), s * (1 - i * 0.17), s * (1 - i * 0.17), '#ffb45c', { glow: 0.8 })
    }
    live = next
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      p.age += dt
      if (p.age > p.life) {
        puffs.splice(i, 1)
        continue
      }
      const u = p.age / p.life,
        s = (p.s + u * 0.42) * clamp((1 - u) * 2.4) * clamp(u * 8)
      box(p.x + p.dx * p.age + Math.sin(p.age * 1.4 + p.spin) * 0.15, p.y + p.age * 0.95, p.z, s, s, s, '#f4f1f6', { shine: 0, turn: turn([0, 1, 0], p.spin + p.age * 0.3) })
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const o = rings[i]
      o.age += dt
      const u = o.age / o.seconds
      if (u >= 1) {
        rings.splice(i, 1)
        continue
      }
      const e = 1 - (1 - u) ** 2.4,
        far = 6 + o.far * e,
        n = Math.min(150, Math.round(30 + far * 1.5)),
        k = (1 - u) ** 1.5
      for (let j = 0; j < n; j++) {
        const a = (j / n) * TAU,
          s = o.size * (0.5 + e) * k * (0.6 + 0.4 * Math.sin(j * 2.3)),
          q = rotate(o.tilt, [Math.sin(a) * far, 0, Math.cos(a) * far])
        box(o.at[0] + q[0], o.at[1] + q[1], o.at[2] + q[2], s, s * 0.6, s, o.colors[j % o.colors.length], { glow: k, turn: turn([0, 1, 0], a) })
      }
    }
  }
  /** A line of light between two places, with small squares that run along it, as in the app. */
  function wire(a, b, t, { rise = 6, color = '#79e2c1', good = 1, phase = 0, step = 1.5, fat = 1 } = {}) {
    const far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      n = Math.max(6, Math.round(far / step)),
      at = (u) => [mix(a[0], b[0], u), mix(a[1], b[1], u) + Math.sin(u * Math.PI) * rise, mix(a[2], b[2], u)]
    for (let i = 1; i < n; i++) {
      if (good < 0.5 && i % 3 === 0) continue
      const u = i / n,
        p = at(u),
        s = (good < 0.5 ? 0.24 : 0.2) * fat
      box(p[0], p[1], p[2], s, s, s, color, { glow: good < 0.5 ? 0.42 : 0.5 })
    }
    if (good > 0.5)
      for (let i = 0; i < 3; i++) {
        const p = at((t * 0.22 + i / 3 + phase) % 1)
        box(p[0], p[1], p[2], 0.46 * fat, 0.46 * fat, 0.46 * fat, '#f2ffd9', { glow: 0.9, turn: turn([0.4, 1, 0.2], t * 3 + i) })
      }
  }
  return { batch: stream, box, burst, firework, ring, smoke, wire, begin: stream.begin, update, send: stream.send, get count() { return stream.parts[0].count } }
}
