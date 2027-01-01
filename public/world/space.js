/**
 * What is between the planets: their ways around the sun, a belt of stones, a comet now and then, and dust that shows how
 * fast one flies.
 */
Fl.space = (kit, R, ids, { phone }) => {
  const { add, sub, times, cross, unit, dot, clamp, smooth, turn, spin, rotate, random, mix, ease, light, TAU } = Fl.math
  const r = random(21)
  const BELT = 91
  const Y = [0, 1, 0]

  /** Turned so that the long side follows this way. */
  const facing = (way) => spin(turn(Y, Math.atan2(way[0], way[2])), turn([1, 0, 0], -Math.asin(clamp(way[1], -1, 1))))

  // ---- The ways of the planets -----------------------------------------------------------------------------------------
  const orbits = ids.map((id, i) => {
    const plan = Fl.orbits[id]
    return { ...plan, id, i, angle: plan.from, tidy: -1, out: null, along: null, seed: i * 1.7 + 0.6 }
  })
  /** How far a way is in the same plane as all others. Before there is order, each one has a plane of its own. */
  function settle(o, tidy) {
    if (o.tidy === tidy) return
    o.tidy = tidy
    const q = turn([Math.cos(o.node), 0, Math.sin(o.node)], o.tilt * (1 - tidy))
    o.out = rotate(q, [0, 0, o.far])
    o.along = rotate(q, [o.far, 0, 0])
  }
  for (const o of orbits) settle(o, 0)
  const place = (o, a = o.angle) => add(times(o.out, Math.cos(a)), times(o.along, Math.sin(a)))
  /**
   * Everybody moves on, as far as they get in this time. `blocks(i, at)` says whether a planet would be in the way at a
   * place, because somebody looks at another one there. `with_` is how fast the one they look at goes around. Who has to
   * get out of the way does so in `real` time, also when time goes slowly for everybody else.
   */
  function run(dt, real, blocks, with_) {
    for (const o of orbits) {
      const rate = TAU / o.year,
        next = o.angle + rate * dt
      if (!blocks || !blocks(o.i, place(o, next))) {
        o.angle = next
        o.hurry = ease(o.hurry ?? 0, 0, 4, real)
        continue
      }
      // It waits beside the picture, which means that it goes along with it.
      const waits = o.angle + with_ * dt
      if (!blocks(o.i, place(o, waits))) {
        o.angle = waits
        continue
      }
      // It is in the way already: on to the closer side, where nobody looks. If there is none, it goes on as it likes.
      let side = 0
      for (let k = 1; k < 40; k++) {
        const free = [1, -1].find((s) => !blocks(o.i, place(o, o.angle + s * k * 0.08)))
        if (free) {
          side = free
          break
        }
      }
      o.hurry = ease(o.hurry ?? 0, side * 1.5, 5, real)
      o.angle = (side ? waits : next) + o.hurry * real
    }
  }
  const PALE = light('#9db4ff', 0.9),
    GOOD = light('#d1fe69', 1)
  /** The lines as the renderer wants them. `lit` is how bright all of them are. */
  const lines = (lit) =>
    orbits.map((o) => ({
      out: o.out, along: o.along, at: o.angle % TAU, whole: o.tidy, seed: o.seed,
      wide: mix(1.6, 2.2, o.tidy),
      color: [0, 1, 2].map((k) => mix(PALE[k], GOOD[k], o.tidy)),
      base: mix(0.34, 0.46, o.tidy) * lit,
    }))

  // ---- Stones ------------------------------------------------------------------------------------------------------------
  /** Some of them have a light, because somebody builds there as well. */
  const belt = (() => {
    const m = Fl.boxes.model(),
      tones = ['#6f6076', '#85707f', '#9a8288', '#5d5570', '#b09590'],
      [FAR, WIDE] = Fl.orbits.BELT
    m.at({ group: BELT }, () => {
      const n = phone ? 260 : 640
      for (let i = 0; i < n; i++) {
        const a = r() * TAU,
          far = FAR + (r() + r() - 1) * WIDE * 1.5,
          y = (r() + r() - 1) * 2.2,
          x = Math.sin(a) * far,
          z = Math.cos(a) * far
        if (i % 11) {
          const s = 0.22 + r() ** 3 * 0.85
          m.box(x, y, z, s * (0.8 + r() * 0.7), s, s * (0.8 + r() * 0.6), r.pick(tones), 'rock', { turn: turn([r() - 0.5, r() - 0.5, r() - 0.5], r() * 6) })
          continue
        }
        // The big ones are out of cubes, like everything here, and have dents.
        const s = 0.8 + r() * 0.95,
          soft = Fl.planet.hills(i),
          dent = [r() - 0.5, r() - 0.3, r() - 0.5].map((v) => v * 2.2 * s)
        m.at({ x, y, z, angle: r() * TAU }, () => {
          m.solid(
            [-s * 1.5, -s, -s * 1.2], [s * 1.5, s, s * 1.2], phone ? 0.7 : 0.44,
            (a, b, c) => (a / 1.35) ** 2 + (b * 1.15) ** 2 + (c / 1.05) ** 2 < (s * (0.72 + 0.5 * soft(a * 0.9, b * 0.9, c * 0.9))) ** 2 && Math.hypot(a - dent[0], b - dent[1], c - dent[2]) > s * 0.62,
            (a, b, c, up) => (up ? '#c0a79c' : tones[Math.floor(soft(a * 1.3 + 4, b * 1.3, c * 1.3) * 4.99)]),
            'rock',
          )
          if (r() < 0.4) {
            m.box(0, s * 0.7, 0, 0.1, 0.8, 0.1, '#cfd3e6')
            m.box(0, s * 0.7 + 0.8, 0, 0.3, 0.3, 0.3, r.pick(['#ffd45c', '#79e2c1', '#ff9a72', '#c9f55c']), 'flat', { glow: 0.85 })
          }
        })
      }
    })
    const b = Fl.boxes.batch(kit, m.list, { turns: 0 })
    b.room = 34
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
      k = smooth(14, 80, fast)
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
    const far = Math.hypot(...sub(to, at)),
      k = smooth(0, 0.12, u) * smooth(1, 0.86, u) * smooth(130, 170, far)
    if (u < 0 || k < 0.01) return
    if (!comet.from) {
      const y = 0.55 + r() * 0.6
      aim(to, at, [-0.5 + r() * 0.5, y + 0.3], [1.15, y - 0.5 - r() * 0.4])
    }
    // The further away one looks from, the bigger it has to be.
    const big = mix(1, far / 245, 0.8),
      head = add(comet.from, times(comet.way, u)),
      back = unit(comet.way),
      q = facing(back),
      side = unit(cross(Y, back))
    sparks.box(...head, 3.1 * k * big, 3.1 * k * big, 3.1 * k * big, '#ffffff', { glow: 1, turn: spin(q, turn([1, 0.4, 0.2], t * 3)) })
    // Long pieces that lie along its way, so that the tail is one line with a frayed end.
    for (let i = 0; i < 44; i++) {
      const w = i / 44,
        s = (2.1 * (1 - w) ** 1.5 + 0.16) * k * big,
        p = sub(head, times(back, (2 + i * 1.5 + w * w * 22) * big)),
        o = Math.sin(i * 2.4 + t * 2) * w * 2.6 * big
      sparks.box(p[0] + side[0] * o, p[1] + Math.cos(i * 1.7 + t * 2.6) * w * 2.6 * big, p[2] + side[2] * o, s, s, 2.4 * big + s * 1.6, i < 5 ? '#f2fbff' : i % 4 ? '#8fcbff' : '#d1fe69', { glow: (1 - w) * 0.95, turn: q })
    }
  }

  let last = { to: [0, 109, 245], at: [0, 0, 0] }
  function update(t, dt, { sparks, eye: to, at, calm }) {
    R.group(BELT, { turn: turn([0.03, 1, 0.02], t * 0.05) })
    if (calm) return
    moveComet(sparks, t, to, at)
    moveDust(sparks, to, at, dt)
    last = { to, at }
  }
  return {
    orbits, settle, place, run, lines, update, batches: [belt],
    /** Somebody wants to see the comet now, from the left side of the picture to the middle of it. */
    call(t, from = [-1.1, 0.92], to = [0.42, 0.2]) {
      comet.start = t
      aim(last.to, last.at, from, to)
    },
    /** A jump of the camera is no flight. */
    rest: () => ((eye = null), (speed = [0, 0, 0])),
  }
}
