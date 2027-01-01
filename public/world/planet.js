/**
 * One planet: a ball out of small cubes with a flat top, and on it a place where somebody builds. It exists twice in
 * the same bricks: how it is before there is a project, and how it is when everything has its place. A wave that
 * starts at its heart brings it from one to the other, and back. Everything on a planet is counted from its middle.
 */
Fl.planet = (() => {
  const M = Fl.math
  const { random, clamp, turn, TAU } = M
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1]

  /** Soft hills between 0 and 1, the same on every visit. */
  function hills(seed) {
    const h = (x, y, z) => {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ seed)
      n = Math.imul(n ^ (n >>> 13), 1274126177)
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296
    }
    return (x, y, z) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        k = Math.floor(z),
        s = (t) => t * t * (3 - 2 * t),
        u = s(x - i),
        v = s(y - j),
        w = s(z - k),
        m = M.mix
      return m(
        m(m(h(i, j, k), h(i + 1, j, k), u), m(h(i, j + 1, k), h(i + 1, j + 1, k), u), v),
        m(m(h(i, j, k + 1), h(i + 1, j, k + 1), u), m(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v),
        w,
      )
    }
  }

  const FLAT = 2.7 // how flat the top is: 2 would be a ball
  /** How high the ground is at a place, without hills. */
  const dome = (R, x, z) => {
    const r = Math.hypot(x, z) / R
    return r >= 1 ? 0 : R * (1 - r ** FLAT) ** (1 / FLAT)
  }

  /** How far the ground is from the middle in this direction. */
  const surface = (R, [x, y, z]) => {
    const k = y > 0 ? FLAT : 2.05
    return R / (Math.hypot(x, z) ** k + Math.abs(y) ** k) ** (1 / k)
  }

  /**
   * The tools a scene gets. `m` draws what stands there in the end. What is drawn inside `was` is only there before,
   * and what is drawn inside `comes` lies somewhere else until the wave reaches it.
   */
  function site(R, seed, cell) {
    const r = random(seed),
      model = Fl.boxes.model(),
      old = Fl.boxes.model(),
      lamps = [],
      cold = []
    const top = (x, z) => Math.round(dome(R, x, z) / cell) * cell
    /** Everything that `draw` adds to the list, one by one. */
    const added = (list, draw) => {
      const from = list.length
      draw()
      return list.slice(from)
    }
    const t = {
      m: model,
      old,
      r,
      R,
      cell,
      top,
      X,
      Y,
      Z,
      lamps,
      cold,
      spots: {},
      crew: [],
      moves: [],
      /** A lamp that shines when somebody has turned it on. */
      lamp: (x, y, z, color = '#ffc27a', reach = 6, power = 1) => lamps.push({ x, y, z, color: M.light(color), reach, power }),
      /** Light that is there only before. */
      alarm: (x, y, z, color = '#ff5a4a', reach = 6, power = 1) => cold.push({ x, y, z, color: M.light(color), reach, power }),
      /**
       * Bricks that lie around before. `place(b, i)` gives the place where a brick is then: x, y, z. Without one it is
       * not there yet and grows. `how` is ground or space.
       */
      comes(draw, place, { how, needs = 6 } = {}) {
        for (const [i, b] of added(model.list, draw).entries()) {
          const at = place?.(b, i)
          if (at) {
            b.from = at
            b.needs = needs * (0.8 + r() * 0.4)
            if (how) b.lies = Fl.boxes.lies[how]
          } else {
            b.from = [b.x, b.y - b.h * 0.5, b.z]
            b.needs = -needs * (0.5 + r() * 0.4)
          }
        }
      },
      /** What grows with the wave, and is not there before. */
      grows: (draw, needs = 5) => t.comes(draw, null, { needs }),
      /** Flies away as soon as the wave comes. */
      was(draw) {
        for (const b of added(old.list, () => draw(old))) {
          b.from = [b.x, b.y, b.z]
          b.needs = 0.6
        }
      },
      /** Stands on the ball like a tree, wherever that is. `draw` gets a pen of its own, with the ground at 0. */
      stand(dir, draw) {
        const pen = Fl.boxes.model(),
          up = M.unit(dir),
          far = surface(R, up) - 0.35,
          side = M.cross([0, 1, 0], up),
          q = Math.hypot(...side) < 1e-4 ? [0, 0, 0, 1] : turn(side, Math.acos(clamp(up[1], -1, 1)))
        draw(pen)
        for (const b of pen.list) {
          const at = M.add(M.times(up, far), M.rotate(q, [b.x, b.y, b.z]))
          model.list.push({ ...b, x: at[0], y: at[1], z: at[2], turn: b.turn ? M.spin(q, b.turn) : q })
        }
      },
      /** Something on the sides of the ball, all around: `draw(pen, i)`. Nothing of it stands in the scene on top. */
      scatter(n, draw, { from = -0.72, to = 0.5, clear } = {}) {
        for (let i = 0, k = 0; i < n && k < n * 12; k++) {
          const y = M.mix(from, to, r()),
            a = r() * TAU,
            s = Math.sqrt(1 - y * y),
            d = [Math.sin(a) * s, y, Math.cos(a) * s]
          if (clear?.(d)) continue
          t.stand(d, (pen) => draw(pen, i))
          i++
        }
      },
      /**
       * A moon in a group of its own, so far away from the middle. The planet turns the group around itself, and the moon
       * always shows the same side to it, like ours.
       */
      moon(group, far, size, tones, { y = 0, soft = hills(group), dents = 5, more } = {}) {
        const pits = Array.from({ length: dents }, () => M.times(M.unit([r() - 0.5, r() - 0.5, r() - 0.5]), size * 1.06))
        model.at({ group, x: far, y }, () => {
          model.solid(
            [-size, -size, -size], [size, size, size], cell * (size < 1.6 ? 0.5 : 0.62),
            (a, b, c) => Math.hypot(a, b, c) <= size && pits.every(([x, y, z], i) => Math.hypot(a - x, b - y, c - z) > size * (0.24 + 0.07 * (i % 3))),
            (a, b, c) => tones[Math.min(tones.length - 1, Math.floor(soft(a * 0.9 + 7, b * 0.9, c * 0.9) * tones.length))],
            'rock',
          )
          more?.(model)
        })
      },
      /** A free place on the ground, not further than `far` from the middle and not closer than `near`. */
      around(near, far, from = 0, to = TAU) {
        const a = from + r() * (to - from),
          d = Math.sqrt(M.mix(near * near, far * far, r())),
          x = Math.cos(a) * d,
          z = Math.sin(a) * d
        return [x, top(x, z), z]
      },
    }
    return t
  }

  /** The ball itself. `ground(x, z)` may dig, and `paint` gets a place, its height over the ball and whether it is on top. */
  function ball(t, { R, cell, dig, paint }) {
    const { m } = t
    const inside = (x, y, z) => {
      const r = Math.hypot(x, z)
      if (r >= R) return false
      const k = y > 0 ? FLAT : 2.05,
        full = (r / R) ** k + (Math.abs(y) / R) ** k <= 1
      return full && !dig?.(x, y, z)
    }
    m.solid([-R, -R, -R], [R, R, R], cell, inside, paint, 'grass')
  }

  /** Builds a planet from its plan: what is drawn, where lamps and figures are, and how it moves. */
  function make(kit, plan, { phone }) {
    const R = plan.R ?? 12,
      cell = phone ? 1.2 : 0.8,
      t = site(R, plan.seed, cell)
    ball(t, { R, cell, dig: plan.dig, paint: plan.paint(t) })
    const scene = plan.draw(t) ?? {}
    // Fledgent comes here, too, with the right thing for this planet in front of it. It floats a bit above the ground.
    const { x, z, y = 1.3, ...as } = plan.help ?? {},
      help = plan.help ? Fl.bit.make({ at: [x, t.top(x, z) + y, z], high: 4.6, ...as }) : null
    help?.draw(t.m)
    const heart = plan.heart ?? [0, R, R * 0.5]
    // The wave comes to each brick after as many units as it is away from the heart.
    for (const b of t.m.list) if (b.from) b.start = Math.max(0, Math.hypot(b.x - heart[0], b.y - heart[1], b.z - heart[2]) - Math.abs(b.needs) * 0.3)
    for (const b of t.old.list) b.start = Math.max(0, Math.hypot(b.x - heart[0], b.y - heart[1], b.z - heart[2]) - 1)
    const before = []
    for (const b of t.m.list) {
      if (!b.from) before.push(b)
      else if (b.needs > 0 && b.lies !== 2) before.push({ ...b, x: b.from[0], y: b.from[1], z: b.from[2], group: b.group })
    }
    before.push(...t.old.list)
    const far = Math.max(...t.m.list.map((b) => (b.start ?? 0) + Math.abs(b.needs ?? 0))) + 1
    const batch = Fl.boxes.batch(kit, t.m.list, { tile: 14, turns: 1, arc: 1.2, waits: true }),
      gone = t.old.list.length ? Fl.boxes.batch(kit, t.old.list, { tile: 30, turns: 0 }) : null
    if (gone) gone.leaves = true
    return { ...plan, R, cell, heart, far, help, batch, gone, before, after: t.m.list, lamps: t.lamps, cold: t.cold, spots: t.spots, crew: t.crew, moves: t.moves, top: t.top, scene, boxes: t.m.list.length + t.old.list.length }
  }
  /** A number between 0 and 1 for two whole ones, always the same. */
  const dice = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  return { make, hills, dome, surface, dice }
})()
