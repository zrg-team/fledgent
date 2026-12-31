/**
 * The flag of the visitor. It runs to where the pointer shows, and the army looks where it is. Before there is a
 * project it only reaches the ones who are close, and the circle of color around it is as big as its crowd.
 */
Fl.flag = (ground) => {
  const { ease, mix, clamp, turn } = Fl.math
  const PAST = 96, // places it remembers, sixty for each second
    LIME = '#d1fe69'
  const past = new Float32Array(PAST * 2)
  let head = 0,
    rest = 0
  const flag = {
    x: -5,
    z: 7,
    y: 0,
    on: 0, // 0 is rolled up
    wish: 1,
    reach: 3, // how far one can see from there in the fog
    crowd: 0, // how many follow it by hand
    most: 130, // and how many may, until the visitor has taken it
    idle: 0, // seconds since somebody pointed somewhere else
    speed: 0,
    goal: [-5, 7],
    /** Somebody points at this place. */
    to(x, z) {
      const [a, b] = ground.closest(x, z)
      if (Math.hypot(a - flag.goal[0], b - flag.goal[1]) > 0.4) flag.idle = 0
      flag.goal = [a, b]
    },
    /** It is there at once. */
    set(x, z) {
      flag.to(x, z)
      ;[flag.x, flag.z] = flag.goal
      for (let i = 0; i < PAST; i++) past.set(flag.goal, i * 2)
    },
    /** Where it was some time ago: the ones further back start to run later. */
    ago(seconds, out) {
      const back = clamp(seconds * 60, 0, PAST - 2),
        i = Math.floor(back),
        u = back - i,
        a = ((head - i + PAST) % PAST) * 2,
        b = ((head - i - 1 + PAST) % PAST) * 2
      out[0] = mix(past[a], past[b], u)
      out[1] = mix(past[a + 1], past[b + 1], u)
    },
    update(dt) {
      flag.idle += dt
      flag.on = ease(flag.on, flag.wish, 5, dt)
      const dx = flag.goal[0] - flag.x,
        dz = flag.goal[1] - flag.z,
        far = Math.hypot(dx, dz)
      const step = far > 0.01 ? Math.min(far, Math.min(46, far * 9 + 0.6) * dt) : 0
      if (step) {
        flag.x += (dx / far) * step
        flag.z += (dz / far) * step
      }
      flag.speed = ease(flag.speed, dt ? step / dt : 0, 12, dt)
      const y = ground.at(flag.x, flag.z)
      if (y > ground.NONE) flag.y = ease(flag.y, y, 12, dt)
      for (rest += dt; rest > 1 / 60; rest -= 1 / 60) {
        head = (head + 1) % PAST
        past[head * 2] = flag.x
        past[head * 2 + 1] = flag.z
      }
    },
    /** A pole and cloth that waves, more of it when it runs. */
    draw(sparks, t) {
      const k = flag.on
      if (k < 0.02) return
      const { x, z } = flag,
        y = flag.y,
        high = 3.5 * k,
        lean = turn([0, 0, 1], clamp(flag.speed * 0.012, 0, 0.3))
      sparks.box(x, y + high / 2, z, 0.12, high, 0.12, '#f4f7ff', { turn: lean })
      sparks.box(x, y + high + 0.08, z, 0.26 * k, 0.26 * k, 0.26 * k, LIME, { glow: 0.8 })
      const parts = 7
      for (let i = 0; i < parts; i++) {
        const u = i / parts,
          wave = Math.sin(t * (6 + flag.speed * 0.2) - i * 0.85) * (0.06 + u * 0.16)
        // The end of the cloth has a notch.
        for (const s of [1, -1]) {
          if (i === parts - 1 && s > 0) continue
          sparks.box(x + 0.16 + (i + 0.5) * 0.24 * k, y + high - 0.52 * k + (s * 0.23 + wave * 0.3) * k, z + wave, 0.25 * k, 0.46 * k, 0.07, i & 1 ? LIME : '#c3f152', { glow: 0.3 })
        }
      }
    },
  }
  flag.set(...flag.goal)
  return flag
}
