/**
 * The terrain of each planet is a smooth mesh. Buildings and props above it change when the wave
 * reaches them. Everything on a planet is counted from its middle.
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

  /** Distance to the sphere along the third axis, before any digging. */
  const dome = (R, x, z) => Math.sqrt(Math.max(0, R * R - x * x - z * z))

  /**
   * The tools a scene gets. `m` draws what stands there in the end. What is drawn inside `was` is only there before,
   * and what is drawn inside `comes` lies somewhere else until the wave reaches it.
   */
  function site(kit, R, seed, cell, shape) {
    const r = random(seed),
      model = Fl.boxes.model(),
      old = Fl.boxes.model(),
      lamps = [],
      cold = [],
      platforms = []
    // Scenery and characters follow the same continuous surface as the mesh.
    const top = (x, z) => {
      for (const p of platforms) if ((x - p.x) ** 2 + (z - p.z) ** 2 <= p.radius ** 2) return p.y
      const y = dome(R, x, z)
      return shape ? shape(x, y, z)[1] : y
    }
    /** Everything that `draw` adds to the list, one by one. */
    const added = (list, draw) => {
      const from = list.length
      draw()
      return list.slice(from)
    }
    const t = {
      m: model,
      globes: [],
      globe(body) {
        t.globes.push(Fl.globe(kit, body))
      },
      old,
      r,
      R,
      cell,
      top,
      platform(x, y, z, radius, h, color) {
        const r = radius, a = h / 2
        t.globe({
          radius, middle: [x, y + a, z], pattern: 'deck', colors: [color, '#8bdfff'],
          profile: [
            [r - 0.4, -a], [r - 0.22, -a], [r - 0.07, -a + 0.05], [r, -a + 0.13],
            [r, a - 0.13], [r - 0.05, a - 0.04], [r - 0.14, a], [r - 0.3, a],
          ],
        })
        platforms.unshift({ x, y: y + h, z, radius })
      },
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
      stand(dir, draw, heading) {
        const pen = Fl.boxes.model(),
          up = M.unit(dir),
          far = R - 0.16,
          side = M.cross([0, 1, 0], up),
          q = heading != null ? M.spin(turn(Y, heading), turn(X, Math.acos(up[1])))
            : Math.hypot(...side) < 1e-4 ? [0, 0, 0, 1] : turn(side, Math.acos(clamp(up[1], -1, 1)))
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
      moon(group, far, size, tones, { y = 0, dents = 5, more } = {}) {
        const pits = Array.from({ length: dents }, () => M.times(M.unit([r() - 0.5, r() - 0.5, r() - 0.5]), size))
        t.globe({
          radius: size, middle: [far, y, 0], group, steps: 40,
          shape: craters(size, pits.map((p, i) => [...p, size * (0.24 + 0.07 * (i % 3))])),
          colors: tones,
        })
        if (more) model.at({ group, x: far, y }, () => more(model))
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

  /** Press a shallow round bowl into the surface at each impact. */
  function craters(radius, pits) {
    return (x, y, z) => {
      let depth = 0
      for (const [a, b, c, r] of pits) {
        const d = ((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r)
        if (d < 1) depth = Math.max(depth, r * 0.45 * (1 - d) ** 2)
      }
      const k = 1 - depth / radius
      return [x * k, y * k, z * k]
    }
  }

  /** Builds a planet from its plan: what is drawn, where lamps and figures are, and how it moves. */
  function make(kit, plan, { phone }) {
    const R = plan.R ?? 12,
      cell = phone ? 1.2 : 0.8,
      shape = plan.pits ? craters(R, plan.pits) : plan.shape,
      t = site(kit, R, plan.seed, cell, shape)
    t.globe({ radius: R, shape, pattern: plan.pattern, colors: plan.colors, steps: phone ? 80 : 112 })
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
    return { ...plan, R, cell, heart, far, help, globes: t.globes, batch, gone, before, after: t.m.list, lamps: t.lamps, cold: t.cold, spots: t.spots, crew: t.crew, moves: t.moves, top: t.top, scene, boxes: t.m.list.length + t.old.list.length }
  }
  /** A number between 0 and 1 for two whole ones, always the same. */
  const dice = (a, b) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  return { make, hills, dome, dice }
})()
