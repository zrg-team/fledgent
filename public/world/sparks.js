/** Everything small that flies: smoke, confetti, fireworks, birds, crates and the light on the wires. */
Fl.sparks = (kit, most = 4600) => {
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
    if (live.length > 1500) live = live.slice(-1500)
  }
  /** A rocket that rises and opens at the top. */
  function firework(x, z, high, colors) {
    live.push({ x, y: 2, z, vx: (r() - 0.5) * 2, vy: high * 1.25, vz: (r() - 0.5) * 2, hex: '#fff2c4', size: 0.22, age: 0, life: 0.95, glow: 1, fall: 6, drag: 0.4, spin: 0, trail: true, then: colors })
  }
  /** Somebody throws a crate, and it lands where it is needed. */
  function toss(from, to, hex) {
    live.push({ toss: true, from, to, hex, age: 0, life: 0.75 + r() * 0.35, spin: 4 + r() * 6 })
  }
  const puffs = []
  function smoke(x, y, z) {
    puffs.push({ x: x + (r() - 0.5) * 0.2, y, z: z + (r() - 0.5) * 0.2, age: 0, life: 2.6 + r() * 1.4, s: 0.14 + r() * 0.14, dx: 0.3 + r() * 0.4, spin: r() * 3 })
  }

  const birds = Array.from({ length: 11 }, (_, i) => ({ a: 0.4 + (i % 6) * 0.055 + (i > 5 ? 2.4 : 0), R: 31 + (i % 6) * 1.5 + (i > 5 ? 9 : 0), y: 15 + (i % 3) * 0.9 + (i > 5 ? 5 : 0), p: i * 0.7 }))
  function update(dt, t) {
    const next = []
    for (const p of live) {
      p.age += dt
      if (p.age >= p.life) {
        if (p.then) burst(p.x, p.y, p.z, p.then, { count: 80, speed: 10, life: 1.5, size: 0.26, fall: 5, drag: 1.9 })
        continue
      }
      if (p.toss) {
        const u = p.age / p.life,
          s = 0.5 * clamp((1 - u) * 6 + 0.3)
        next.push(p)
        box(mix(p.from[0], p.to[0], u), mix(p.from[1], p.to[1], u) + Math.sin(u * Math.PI) * 3.4, mix(p.from[2], p.to[2], u), s, s, s, p.hex, { look: 0, turn: turn([0.4, 1, 0.3], p.age * p.spin) })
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
      if (p.trail) box(p.x, p.y - 0.5, p.z, s * 0.7, 0.8, s * 0.7, '#ffb45c', { glow: 0.8 })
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
    for (const b of birds) {
      const a = b.a + t * 0.11,
        x = Math.cos(a) * b.R,
        z = Math.sin(a) * b.R * 0.8 - 4,
        y = b.y + Math.sin(t * 0.7 + b.p) * 1.1,
        yaw = -a - Math.PI / 2,
        q = turn([0, 1, 0], yaw),
        flap = Math.sin(t * 9 + b.p) * 0.65
      box(x, y, z, 0.62, 0.2, 0.22, '#ffffff', { turn: q })
      for (const s of [-1, 1]) {
        const o = rotate(q, [0, 0.05 + Math.abs(Math.sin(flap)) * 0.12 * Math.sign(flap), s * 0.36])
        box(x + o[0], y + o[1], z + o[2], 0.32, 0.07, 0.62, '#e6eefb', { turn: Fl.math.spin(q, turn([1, 0, 0], -s * flap)) })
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
  return { batch: stream, box, burst, firework, toss, smoke, wire, begin: stream.begin, update, send: stream.send, get count() { return stream.parts[0].count } }
}
