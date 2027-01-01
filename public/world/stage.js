/**
 * The solar system as one thing: it moves the camera and the planets, lets order run over them and keeps the picture
 * smooth. The page only tells it what to show.
 */
Fl.stage = (canvas, layer, { calm = false, phone = false } = {}) => {
  const M = Fl.math
  const { mix, mix3, clamp, smooth, ease, inOut, light, add, sub, times, unit, dot, rotate, turn, spin, TAU } = M
  const R = Fl.renderer(canvas)
  if (!R) return null
  const kit = R.kit
  // The best guess until the graphics card is measured.
  R.level = phone ? 3 : 1
  Fl.boxes.coarse = phone ? 1.4 : 1

  const SUN = Fl.orbits.SUN
  // The part of a planet that has light of its own: what stands on top of it.
  const room = { min: [-13.6, 3, -13.6], size: [27.2, 26, 27.2], cell: phone ? 1 : 0.6 }
  const sheet = Fl.bits.sheet(kit, Fl.team),
    crews = Fl.crew(kit, sheet),
    sparks = Fl.sparks(kit),
    plates = Fl.signs.plates(kit),
    center = Fl.center(kit, R),
    space = Fl.space(kit, R, [...Fl.plans.map((p) => p.id), 'project'], { phone }),
    ship = Fl.ship(kit, R)
  const planets = [],
    bodies = [], // all of them, and the world of the project comes last
    OWN = Fl.plans.length,
    line = Fl.volume.line
  let project = null
  // Without movement the first picture has to be right, so there the page waits for its light.
  if (!calm) line.open()
  const FROM = -2
  /** One planet after the other, so that the page stays awake while they are made. */
  function* worlds() {
    for (const [i, plan] of Fl.plans.entries()) {
      const p = Fl.planet.make(kit, plan, { phone })
      yield
      Object.assign(p, {
        i, size: space.orbits[i].size, at: space.place(space.orbits[i]), turn: [0, 0, 0, 1],
        spin: i * 1.3, // how far it has turned around itself
        close: 0, // how close one is to it
        people: crews.group(p),
        light: Fl.volume(kit, room),
        mess: Fl.volume(kit, room),
        // How far order has come. With `runs` somebody has started it, otherwise it goes where the page wants it.
        wave: { far: FROM, goal: FROM, runs: false, edge: 0 },
        over: 0, // how much somebody points at it
        pointed: false,
        solved: false,
        heard: 0, // whether Fledgent in the middle knows about it
        counted: 0, // whether the project has its part for it
        helps: 0, // how far Fledgent has come down here
        orbit: space.orbits[i],
      })
      p.batch.clock = FROM
      if (p.gone) p.gone.clock = FROM
      // What one sees first comes first.
      p.mess.light([p.before], p.cold)
      planets.push(p)
      bodies.push(p)
      yield
    }
    project = Fl.project(kit, R, crews, room, { sparks, phone })
    const o = space.orbits[OWN]
    space.settle(o, 1)
    bodies.push(Object.assign(project, { i: OWN, orbit: o, size: o.size, at: space.place(o), turn: [0, 0, 0, 1], spin: 0, close: 0, over: 0, pointed: false }))
    yield
    for (const p of planets) p.light.light([p.after], p.lamps)
  }

  const state = {
    seconds: 0,
    clock: 0,
    running: false,
    tired: false,
    lazy: 0,
    dim: 0,
    blur: 0,
    fade: 0,
    fadeColor: [0.02, 0.04, 0.09],
    plusHover: false,
    /** Where the pointer is on the screen, and whether the ship follows it. */
    pointer: null,
    // The dark behind the words: left, right, top, bottom, everywhere, where the top and the bottom end, and where the
    // words at the side begin.
    veil: [0, 0, 0.5, 0, 0, 0.5, 0.5, 0.5],
    veilGoal: null,
  }
  const listeners = {}
  const on = (name, fn) => ((listeners[name] ??= []).push(fn), () => (listeners[name] = listeners[name].filter((f) => f !== fn)))
  const tell = (name, value) => listeners[name]?.forEach((f) => f(value))

  // ---- Camera --------------------------------------------------------------------------------------------------------
  const base = { at: [0, 0, 0], yaw: 0, pitch: 0.42, far: 215, fov: 30, shift: [0, 0], blur: 0.6, focus: 0 }
  const camera = { now: { ...base, far: 430, pitch: 0.7 }, goal: { ...base }, speed: 2.2, tween: null, turnBy: [0, 0], turnGoal: [0, 0], look: [0, 0], lookGoal: [0, 0], zoom: 1, zoomGoal: 1 }
  const fields = ['yaw', 'pitch', 'fov', 'blur', 'focus']
  /** The same angle, as close as possible to another one. */
  const beside = (angle, other) => angle + Math.round((other - angle) / TAU) * TAU
  /** Where something on a planet is right now. */
  const there = (p, v) => add(p.at, rotate(p.turn, times(v, p.size)))
  /**
   * A shot with `on` belongs to a planet and goes along with it. `aside` is from where one looks, counted from the line
   * that goes from the sun through the planet, and `face` is the side of the planet that one sees.
   */
  const settle = (shot) => {
    const s = { ...base, ...shot },
      p = bodies[s.on]
    if (!p) return s
    const { angle, size } = p.orbit,
      yaw = angle + s.aside
    return { ...s, at: add(p.at, rotate(turn([0, 1, 0], yaw - (s.face ?? p.face)), times(s.at, size))), yaw, far: s.far * size, on: null }
  }
  /**
   * Between two shots. With `wide` the camera flies out on the way, as far as it is from one to the other, so that one
   * sees where one goes and never comes too close to anything.
   */
  function blendShot(one, other, t, wide = 0) {
    const a = settle(one),
      b = settle(other)
    const s = { at: mix3(a.at, b.at, t), shift: [mix(a.shift[0], b.shift[0], t), mix(a.shift[1], b.shift[1], t)] }
    for (const f of fields) s[f] = mix(a[f], f === 'yaw' ? beside(b.yaw, a.yaw) : b[f], t)
    s.far = Math.exp(mix(Math.log(a.far), Math.log(b.far), t))
    if (wide) {
      const way = Math.hypot(...sub(a.at, b.at)),
        k = Math.sin(t * Math.PI) * wide
      s.far += k * way * 0.9
      s.pitch += k * clamp(way / 130) * 0.3
    }
    return s
  }
  /** Where to look from. With `seconds` it is one flight, `via` another place, otherwise the camera follows softly. */
  function look(shot, { seconds = 0, cut = false, speed = 2.2, wide = 0, via } = {}) {
    camera.goal = { ...base, ...shot }
    camera.speed = speed
    if (cut || calm) {
      camera.now = settle(camera.goal)
      camera.tween = null
      space.rest()
    } else camera.tween = seconds ? { from: { ...camera.now }, to: camera.goal, start: state.seconds, seconds, wide, via } : null
  }
  function moveCamera(dt) {
    const c = camera
    if (c.tween) {
      const { from, to, start, seconds, wide, via } = c.tween,
        t = clamp((state.seconds - start) / seconds),
        e = inOut(t)
      if (!via) c.now = blendShot(from, to, e, wide)
      else c.now = e < via.part ? blendShot(from, via.shot, e / via.part, wide) : blendShot(via.shot, to, (e - via.part) / (1 - via.part), wide)
      if (t >= 1) c.tween = null
    } else c.now = blendShot(c.now, c.goal, 1 - Math.exp(-c.speed * dt))
    // While the system comes it stands where the picture before it has it, and only then it follows the pointer.
    const follows = 3 * smooth(1, 3, state.clock)
    for (let i = 0; i < 2; i++) {
      c.turnBy[i] = ease(c.turnBy[i], c.turnGoal[i], 7, dt)
      c.look[i] = ease(c.look[i], c.lookGoal[i], follows, dt)
    }
    c.zoom = ease(c.zoom, c.zoomGoal, 6, dt)
  }
  /** Where the eye is. Without `straight` the visitor can look around a little. */
  function eyeOf(s) {
    const own = s.straight ? 0 : 1,
      yaw = s.yaw + (camera.turnBy[0] + camera.look[0] * 0.06) * own,
      pitch = clamp(s.pitch + (camera.turnBy[1] - camera.look[1] * 0.035) * own, -0.3, 1.5),
      far = s.far * camera.zoom
    return { yaw, pitch, far, eye: [s.at[0] + Math.sin(yaw) * Math.cos(pitch) * far, s.at[1] + Math.sin(pitch) * far, s.at[2] + Math.cos(yaw) * Math.cos(pitch) * far] }
  }

  // ---- Positions on the screen ------------------------------------------------------------------------------------------
  let view = null,
    back = null,
    eye = [0, 0, 400],
    drawn = 0,
    box = { width: 1, height: 1 }
  const where = (p) => {
    if (!view || !p) return null
    const [x, y, w] = M.project(view, p)
    if (w < 1 || Math.abs(x) > 1.25 || Math.abs(y) > 1.25) return null
    return [(x * 0.5 + 0.5) * box.width, (0.5 - y * 0.5) * box.height, w]
  }
  where.size = () => [box.width, box.height]
  /** How many pixels something of this size has, so far away. */
  const sizeOf = (size, far) => (size * box.height) / (2 * far * Math.tan((camera.now.fov * wide()) / 2))
  const talk = Fl.talk(layer, where)
  /** The direction from the eye through this point of the screen. */
  function ray(x, y) {
    if (!back) return [0, 0, -1]
    const u = (x / box.width) * 2 - 1,
      v = 1 - (y / box.height) * 2,
      far = [0, 1, 2, 3].map((i) => back[i] * u + back[4 + i] * v + back[8 + i] + back[12 + i])
    return unit([far[0] / far[3] - eye[0], far[1] / far[3] - eye[1], far[2] / far[3] - eye[2]])
  }
  /** Above the head of somebody. From close by there is a sign, and the words are above that. */
  const head = (p, b, more = 0.35) => there(p, p.people.head(b, more + p.close * 1.15))
  /** Somebody on a planet says something. */
  const say = (i, who, text, more) => {
    const p = bodies[i],
      b = p?.people.bits[who]
    if (!b) return false
    const said = talk.say(() => head(p, b), text, { sign: b.sign, ...more })
    if (said && !more?.quiet) b.hop = 1
    return said
  }

  // ---- Order ---------------------------------------------------------------------------------------------------------
  const part = (p) => clamp((p.wave.far - FROM) / (p.far - FROM))
  function moveWaves(dt) {
    for (const p of planets) {
      const w = p.wave,
        before = w.far
      if (w.runs) {
        w.far = Math.min(p.far, w.far + Math.min(26, 8 + Math.max(0, w.far) * 1.05) * dt)
        if (w.far >= p.far) w.runs = false
      } else {
        w.far = calm ? w.goal : ease(w.far, w.goal, 7, dt)
        if (Math.abs(w.far - w.goal) < 0.1) w.far = w.goal
      }
      const inside = w.far > FROM + 0.2 && w.far < p.far - 0.5
      w.edge = ease(w.edge, inside || Math.abs(w.far - before) > dt ? 1 : 0, 6, dt || 1)
      const over = w.far >= p.far
      p.batch.clock = over ? 1e6 : w.far
      if (p.gone) {
        p.gone.clock = w.far
        p.gone.shown = !over
      }
      if (over && before < p.far) done(p)
      if (!p.solved) p.heard = p.counted = smooth(0.75, 1, part(p))
    }
  }
  const light3 = Fl.signs.real.map((s) => s.color),
    pulses = []
  const LIT = ['#d1fe69', '#ffffff', '#ffd98a']
  /** Light runs from one place to another one in a high bow. Both are functions, because everything moves. */
  const pulse = (from, to, arrive, more) => pulses.push({ from, to, arrive, age: 0, seconds: 1.05, rise: 26, ...more })
  /** Above a planet, and above the building of the project. */
  const above = (p) => add(p.at, [0, (p.R + 5) * p.size, 0]),
    site = () => there(project, [0, mix(project.FLOOR, project.now?.high ?? project.FLOOR, project.state.parts / OWN) + 1, 0])
  /**
   * A planet has everything in its place. Fledgent in the middle hears about it and gets a feather, and from there the
   * light goes on to the project, where one more part is done.
   */
  function done(p) {
    if (p.solved && !p.heard) {
      if (calm || !state.running) p.heard = p.counted = 1
      else
        pulse(() => above(p), () => center.heart, () => {
          p.heard = 1
          center.state.hop = 1
          center.state.flash = Math.max(center.state.flash, 0.45)
          sparks.burst(...center.heart, LIT, { count: 46, speed: 24, life: 1, glow: 0.9, size: 0.55, fall: 1 })
          tell('heard', p)
          pulse(() => center.heart, site, () => {
            p.counted = 1
            project.state.hop = 1
            sparks.burst(...site(), LIT, { count: 40, speed: 13, life: 0.9, glow: 0.9, size: 0.34, fall: 1 })
            tell('counted', p)
          }, { seconds: 0.8, rise: 9 })
        })
    }
    tell('solved', p)
  }
  /** Brings order to a planet, from its heart on. `now` is without a wave. */
  function solve(i, now) {
    const p = planets[i]
    if (!p || p.solved) return
    p.solved = true
    p.wave.goal = p.far
    if (now || calm) {
      if (p.wave.far < p.far) p.wave.far = p.far - 0.01
      p.wave.runs = true
      if (calm) moveWaves(0.1)
      return
    }
    p.wave.runs = true
    const k = p.size
    sparks.burst(...there(p, p.heart), ['#d1fe69', '#ffffff', '#79e2c1', '#ffd98a'], { count: 90, speed: 13 * k, up: 2 * k, life: 1.3, glow: 0.9, size: 0.3 * k, fall: 3 * k })
  }
  /** How far order has come, from 0 to 1. It can go back as well. Solved planets stay as they are. */
  function order(i, much) {
    const p = planets[i]
    if (p && !p.solved) p.wave.goal = much >= 1 ? p.far : mix(FROM, p.far, Math.max(0, much))
  }
  /** Finish even a wave or a delivery that was already on its way when the visitor skipped ahead. */
  function solveAll() {
    pulses.length = 0
    for (const p of planets) {
      p.solved = true
      p.heard = p.counted = 1
      p.wave.runs = false
      p.wave.far = p.wave.goal = p.far
    }
    moveWaves(0)
    center.state.parts = OWN
    if (project) project.state.parts = OWN
  }
  /** Back to the beginning, at once. */
  function reset() {
    for (const p of planets) {
      p.solved = false
      p.heard = p.counted = 0
      p.wave.far = p.wave.goal = FROM
      p.wave.runs = false
    }
    pulses.length = 0
    center.state.goal = center.state.parts = center.state.wanted = 0
    project?.clear()
  }

  // ---- Fledgent in the middle, and the project --------------------------------------------------------------------------
  /**
   * The visitor has created a project. The sun lights up with Fledgent on it, and then the project gets a world of its
   * own close to it. From now on all planets go around both.
   */
  function ignite(wish, { now } = {}) {
    // Somebody was faster than the making of the planets.
    if (making) make(1e9)
    const c = center.state
    project.make(wish)
    // It begins where one sees it best: in front of the sun, on the right side.
    project.orbit.angle = camera.now.yaw + 0.85
    c.goal = 1
    if (now || calm) {
      c.lit = project.state.goal = project.state.there = 1
      return
    }
    c.flash = 1
    sparks.ring([0, 0, 0], { far: 210, seconds: 2.4, size: 1.5 })
    sparks.ring([0, 0, 0], { far: 110, seconds: 1.5, colors: ['#ffffff', '#ffd98a'], size: 1.9, tilt: M.turn([1, 0, 0.3], 0.5) })
    sparks.burst(0, 0, 0, ['#ffd98a', '#ffffff', '#ffb45c', '#d1fe69'], { count: 210, speed: 62, life: 1.9, glow: 1, size: 1, fall: 0, drag: 1.3 })
    pulse(() => center.heart, () => project.at, () => {
      project.state.goal = 1
      sparks.ring(project.at, { far: 34, seconds: 1.3, colors: ['#8ccfff', '#ffffff', '#d1fe69'], size: 0.8 })
      sparks.burst(...project.at, ['#8ccfff', '#ffffff', '#d1fe69', '#8fd45c'], { count: 110, speed: 26, life: 1.3, glow: 0.9, size: 0.6, fall: 0, drag: 1.5 })
      tell('born')
    }, { age: -1, rise: 20 })
  }
  function darken(now) {
    center.state.goal = 0
    pulses.length = 0
    if (project) project.state.goal = 0
    if (now || calm) center.state.lit = 0
  }
  /** Fireworks around the project, and everybody is glad. */
  function party(rockets = 12) {
    if (calm) return
    const tones = ['#d1fe69', '#79e2c1', '#ff9a72', '#c6a7ff', '#ffd45c', '#ffffff'],
      r = Math.random
    center.state.flash = center.state.hop = project.state.hop = 1
    sparks.ring(project.at, { far: 80, seconds: 2, colors: tones, size: 0.7 })
    for (let i = 0; i < rockets; i++)
      setTimeout(
        () => {
          if (!state.running) return
          const a = r() * 6.28,
            far = 13 + r() * 15
          sparks.firework(there(project, [Math.sin(a) * 9, project.FLOOR + 1, Math.cos(a) * 9]), add(project.at, [Math.sin(a) * far, 16 + r() * 12, Math.cos(a) * far]), [tones[i % 6], tones[(i + 2) % 6], '#fff8d8'], { big: 0.44 })
        },
        200 + i * 290,
      )
    for (const p of bodies) for (const b of p.people.bits) b.mood = state.seconds + 5
  }

  // ---- One picture --------------------------------------------------------------------------------------------------------
  /** When somebody looks at one planet, or at the project, the others do not get in the way. */
  function free() {
    const g = camera.goal,
      p = bodies[g.on]
    if (!p && !g.clear) return []
    const from = eyeOf({ ...settle(g), straight: true }).eye
    /** What has to stay free: this much around a place, up to so far behind it, for everybody who looks bigger than `least`. */
    const cone = (at, size, { behind = 1, more = 0, least = 0 }) => {
      const way = sub(at, from),
        far = Math.hypot(...way)
      return { way: times(way, 1 / far), far: far * behind, wide: Math.asin(Math.min(0.99, size / far)) + more, least }
    }
    const cones = p
      ? [
          // Nobody is in front of it or close beside it, nobody big right behind it, and nobody big in front of the sun.
          cone(p.at, 0, { behind: 1.25, more: 0.54 }),
          cone(p.at, (p.R + 3) * p.size, { behind: 99, least: 0.03 }),
          cone([0, 0, 0], 10 * SUN, { more: 0.02, least: 0.05 }),
        ]
      : [
          // A small planet may cross the sun, but not Fledgent on it. And nobody is so close that it fills the picture.
          cone(center.heart, 11 * SUN, {}),
          cone(center.heart, 0, { more: 0.5, least: 0.13 }),
        ]
    const blocks = (i, at) => {
      if (i === g.on || (i === OWN && !project.shown)) return false
      const o = sub(at, from),
        d = Math.hypot(...o),
        size = (bodies[i].R + 4) * bodies[i].size
      if (d < size + 6) return true
      const own = Math.asin(Math.min(0.99, size / d))
      return cones.some((c) => own > c.least && d < c.far + size && Math.acos(clamp(dot(o, c.way) / d, -1, 1)) < own + c.wide)
    }
    return [blocks, p ? TAU / p.orbit.year : 0]
  }
  // It begins to move as softly as it can, because until then there was only a picture of it.
  let pace = 0
  function movePlanets(dt) {
    const t = state.seconds,
      goal = camera.goal
    // Time goes slowly for whoever reads about a planet, and even more for whoever points at one to click it.
    pace = ease(pace, bodies.some((p) => p.pointed) ? 0.08 : bodies[goal.on] ? 0.3 : 1, state.clock < 4 ? 1.1 : 4, dt)
    if (!calm) space.run(dt * pace, dt, ...free())
    const { yaw, pitch } = eyeOf(camera.now)
    for (const p of bodies) {
      const o = p.orbit,
        wants = goal.on === p.i
      if (p !== project) space.settle(o, center.state.goal ? smooth(0.3, 1, part(p)) : ease(o.tidy, 0, 4, dt || 9))
      p.at = space.place(o)
      p.close = smooth(150, 92, camera.now.far / o.size) * smooth(44, 18, Math.hypot(...sub(camera.now.at, p.at)) / o.size)
      // From far away it turns like every planet. Whoever comes closer sees its front, and the project always shows its name.
      const k = p === project ? 1 : Math.max(p.close, wants ? 0.7 : 0),
        front = (wants ? o.angle + goal.aside : camera.now.yaw) - ((wants && goal.face) || p.face)
      if (!calm) p.spin += ((1 - k) * dt * pace * TAU) / o.day
      if (k > 0.001) p.spin += (beside(front, p.spin) - p.spin) * (calm ? 1 : 1 - Math.exp(-7 * k * dt))
      p.turn = spin(turn([Math.cos(p.i * 2.1), 0, Math.sin(p.i * 2.1)], o.lean * (1 - k)), turn([0, 1, 0], p.spin))
      p.over = ease(p.over, p.pointed ? 1 : 0, 10, dt || 1)
      if (p === project) {
        p.update(t, dt, { calm, yaw, pitch })
        continue
      }
      for (const [g, v] of p.scene.moves?.(t, part(p)) ?? []) R.group(g, v)
      p.people.update(t, dt, p.wave.runs || !calm ? p.wave.far : p.wave.goal, calm)
      p.scene.figure?.(R, { t, dt, on: part(p), yaw: yaw - p.spin, calm })
      if (p.help) helper(p, t, dt, yaw, pitch)
    }
  }
  /** Fledgent comes down to a planet as soon as order has passed its place there, and looks at whoever watches. */
  function helper(p, t, dt, yaw, pitch) {
    const on = part(p) > 0.42,
      was = p.helps
    p.helps = calm ? Number(on) : clamp(was + (on ? dt / 0.95 : -dt * 4))
    p.nods = Math.max(0, (p.nods ?? 0) - dt * 1.1)
    if (on && was < 0.62 && p.helps >= 0.62 && p.close > 0.3) {
      const { at } = p.help
      for (let i = 0; i < 9; i++) sparks.smoke(...there(p, [at[0] + Math.sin(i * 0.7) * 1.4, at[1] + 0.1, at[2] + Math.cos(i * 0.7) * 1.4]))
    }
    const k = p.helps,
      fall = clamp(k / 0.62),
      lands = clamp((k - 0.62) / 0.38)
    p.help.pose(R, {
      t: t + p.i * 1.7, yaw: yaw - p.spin, lean: clamp(pitch * 0.5, 0, 0.4), size: k <= 0 ? 0 : clamp(0.3 + k * 2),
      move: [0, (1 - fall * fall) * 13 + Math.sin(lands * Math.PI) * 0.7 + Math.sin(clamp(p.nods) * Math.PI) * 1.1, 0],
      arms: clamp(1.5 - lands * 1.5 + p.nods * 1.5), hop: Math.sin(t * 2.1 + p.i) * 0.6,
    })
  }
  function things(dt) {
    const t = state.seconds
    sparks.begin()
    sparks.update(dt, t)
    for (let i = pulses.length - 1; i >= 0; i--) {
      const o = pulses[i]
      o.age += dt
      if (o.age < 0) continue
      const from = o.from(),
        to = o.to(),
        u = o.age / o.seconds,
        mid = add(mix3(from, to, 0.5), [0, o.rise, 0]),
        at = (e) => add(add(times(from, (1 - e) ** 2), times(mid, 2 * e * (1 - e))), times(to, e * e))
      for (let k = 0; k < 26; k++) {
        const e = clamp(smooth(0, 1, u) - k * 0.013 * Math.sin(clamp(u) * Math.PI))
        const q = at(e),
          s = 1.7 * (1 - k / 27)
        sparks.box(q[0], q[1], q[2], s, s, s, k < 2 ? '#ffffff' : k & 1 ? '#d1fe69' : '#79e2c1', { glow: 0.95, turn: M.turn([0.4, 1, 0.2], t * 4 + k) })
      }
      if (u >= 1) {
        pulses.splice(i, 1)
        o.arrive()
      }
    }
    for (const p of planets) {
      // In the background nobody sees such small things.
      if (p.close < 0.01 && camera.now.far < 130) continue
      const { scene, size } = p,
        fat = p.close > 0.5 ? 0.62 : 1.5
      if (scene.beams && part(p) > 0.99)
        scene.beams.forEach((b, i) => {
          sparks.wire(there(p, b.at), there(p, scene.tower), t, { rise: (2.4 + (i % 3) * 0.9) * size, color: b.waits ? '#ffa45c' : '#79e2c1', good: 1, phase: i * 0.21, step: (fat > 1 ? 1.5 : 0.8) * size, fat: fat * size })
        })
      // The rocket leaves a line of smoke.
      const up = scene.fly && part(p) > 0.99 ? scene.fly(t) : 0
      if (up > 0.2 && up < 45 && !calm && Math.random() < 0.5) sparks.smoke(...there(p, add(scene.pad, [0, Math.max(0, up - 3), 0])))
    }
    // All of them meet in the middle.
    if (center.state.lit > 0.97 && center.state.parts > 0 && camera.now.far < 300)
      for (const i of [0, 1, 2]) {
        const [x, y, z] = center.seats[i],
          high = (center.FLOOR + 1) * SUN
        for (let k = 0; k < 9; k++) {
          const u = (k / 9 + t * 0.16 + i * 0.21) % 1,
            s = 0.95 * Math.sin(u * Math.PI) ** 0.6
          sparks.box(mix(x, x * 0.3, u), mix(y, high, u) + Math.sin(u * Math.PI) * 5, mix(z, z * 0.3, u), s, s, s, k % 3 ? light3[i] : '#ffffff', { glow: 0.55, turn: turn([0.4, 1, 0.2], t * 2 + k) })
        }
      }
    space.update(t, dt, { sparks, eye, at: camera.now.at, calm })
    if (ship.state.on > 0.01 || ship.state.goal) ship.draw(sparks, t)
    tell('things', { t, dt, sparks, plates })
    sparks.send()
  }
  /** Small signs over the heads, for who works there with which harness. Only from close by. */
  function signs() {
    plates.start()
    // The harnesses have their places around the project. Two of them are still free, so whoever could be next looks in.
    const lit = smooth(0.7, 1, center.state.lit) * smooth(420, 300, camera.now.far) * (1 - Math.max(...bodies.map((p) => p.close)))
    if (lit > 0.01)
      center.seats.forEach((at, i) => {
        const guest = i > 2,
          turnsOut = Math.sin(state.seconds * 0.5 + i * 3) * 0.12
        plates.add(guest ? Fl.signs.real.length + ((Math.floor(state.seconds / 7) * 2 + i - 3) % Fl.signs.free.length) : i, ...at, (guest ? 1.5 : 2.1) * SUN * lit, guest ? 0.5 * clamp(Math.sin(((state.seconds % 7) / 7) * Math.PI) * 5) : 1, turnsOut)
      })
    for (const p of bodies) {
      if (p.close < 0.02 || (p === project && !p.shown)) continue
      for (const b of p.people.bits) if (b.shown === 1) plates.add(b.sign, ...there(p, p.people.head(b, 0.72)), 0.47 * p.close * p.size, 1, Math.sin(state.seconds * 1.4 + b.i) * 0.34)
    }
  }

  /** One picture, or with `blind` only what happens until then. */
  function frame(dt, blind) {
    state.seconds += dt
    state.clock += dt
    if (!sheet.done) sheet.sew(state.clock < 1 ? 2 : 6)
    if (!blind) line.work(calm ? 1e9 : state.clock < 1.5 ? 4 : 6)
    moveWaves(dt)
    const sum = (k) => planets.reduce((n, p) => n + p[k], 0)
    center.state.wanted = center.state.goal ? sum('heard') : 0
    if (project) project.state.wanted = project.now ? sum('counted') : 0
    center.state.over = ease(center.state.over, state.plusHover ? 1 : 0, 9, dt)
    burns = burns.map((c, i) => c.map((v, k) => ease(v, wanted[i][k], 3, dt || 9)))
    center.update(state.seconds, dt, { calm, near: smooth(152, 100, camera.now.far), ...eyeOf(camera.now) })
    movePlanets(dt)
    moveCamera(dt)
    if (state.veilGoal) for (let i = 0; i < 8; i++) state.veil[i] = ease(state.veil[i], state.veilGoal[i], 5, dt || 9)
    const e = eyeOf(camera.now)
    ship.update(state.seconds, dt, {
      eye: e.eye, look: unit(sub(camera.now.at, e.eye)), far: e.far, ray, calm,
      want: state.seat ?? state.pointer ?? [box.width * 0.66, box.height * 0.74],
      size: [box.width, box.height],
    })
    signs()
    things(dt)
    if (!blind) {
      for (const p of bodies) p.people.pack(dt)
      paint()
      talk.frame()
    }
    tell('frame', { dt, seconds: state.seconds })
  }
  /** A system that stands still: everything is where it would be some seconds later, and there is one picture of it. */
  function still(seconds = 0) {
    const arrive = () => {
      camera.now = settle(camera.goal)
      camera.tween = null
      for (const p of planets) {
        p.wave.far = p.wave.runs ? p.far - 0.01 : p.wave.goal
        if (p.solved) p.heard = p.counted = 1
      }
      // What is on its way is there.
      for (const o of pulses.splice(0)) o.arrive()
      pulses.length = 0
      center.state.lit = center.state.goal
      if (project) project.state.there = project.state.goal
      frame(0)
    }
    arrive()
    for (let i = 0; i < seconds * 20; i++) frame(0.05, true)
    arrive()
  }

  /** Everything that the graphics card has to know about this picture. */
  const KEY = (() => {
    const az = -0.75,
      el = 0.8
    return [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]
  })()
  /** The light of the sun before there is a project, and afterwards. */
  const DIM = light('#ffd9b8', 1.5),
    WARM = light('#fff0dc', 1.72),
    GALAXY = { at: [...unit([-0.12, 0.02, -0.99]), 0.16], up: [...unit([0.35, 0.75, 0.55]), 0.8] }
  /** The colors in which the sun can burn: the hot and the cool places, its light, and the glow around it. */
  const TONES = { gold: ['#ffe9a0', '#ff8f36', '#ffc678', '#ffb45c'], blue: ['#eefcff', '#3c86ff', '#b4d4ff', '#62a8ff'], violet: ['#fff0ff', '#a957ff', '#e0b8ff', '#b77aff'] }
  let burns = TONES.gold.map((c) => light(c)),
    wanted = burns
  /** Another color for the sun, or the one it had. */
  const tone = (name) => (wanted = (TONES[name] ?? TONES.gold).map((c) => light(c)))
  const extra = {}
  /**
   * From which side a planet gets its light: where the sun is, and a bit from above and from where one looks. So every
   * planet has a day and a night, and one still sees what happens on it.
   */
  function sunOf(p) {
    const v = unit([-p.at[0], 0, -p.at[2]]),
      c = unit([eye[0] - p.at[0], 0, eye[2] - p.at[2]]),
      far = unit([v[0] + c[0] * 0.68, 0.66, v[2] + c[2] * 0.68])
    if (!p.close) return far
    // From close by the sun is in the picture, behind the planet. Its light still comes from the side where it is.
    const right = [c[2], 0, -c[0]],
      side = clamp(dot(v, right) * 5, -1, 1) * 0.72
    return unit(mix3(far, unit([c[0] * 0.6 + right[0] * side, 0.8, c[2] * 0.6 + right[2] * side]), p.close))
  }
  function scene() {
    const s = camera.now,
      { far, eye: e } = eyeOf(s),
      c = center.state,
      warm = center.warm,
      close = planets.reduce((near, p) => Math.max(near, p.close), 0),
      burn = mix(0.66, 1, warm) * (1 - 0.48 * close),
      day = mix3(DIM, WARM, warm)
    eye = e
    const points = [...(extra.points ?? [])]
    if (c.flash > 0.01) points.push({ at: center.heart, reach: 130, color: times([2.6, 2.3, 1.5], c.flash) })
    if (ship.state.beam) points.push({ at: ship.state.beam.to, reach: 17 * ship.state.beam.size, color: light('#d1fe69', 2.2 * ship.state.beam.much) })
    if (c.plus > 0.02) points.push({ at: center.plus, reach: 30, color: light('#c9f55c', 1.3 * c.plus * (1 + c.over)) })
    return {
      camera: { eye: e, at: s.at, fov: s.fov * wide(), near: Math.max(0.6, Math.min(far * 0.12, 26)), far: 1900, shift: s.shift },
      light: {
        stars: 1, warm,
        star: { at: [0, 0, 0], reach: 320, color: times(burns[2], 1.9 * burn) },
        haze: light('#141c44', 1), thick: 0.0009, above: light('#7f95e0', 0.44), clear: Math.max(240, far), below: light('#4a3a86', 0.36),
        rays: extra.points ? 0 : 0.6 * burn,
      },
      seconds: state.seconds,
      room,
      // Without movement there is only this one picture, so everything in it has to be right.
      fresh: !state.running,
      worlds: [
        ...planets.map((p) => ({
          at: p.at, turn: p.turn, size: p.size, sun: sunOf(p), color: times(day, mix(1.18, 0.9, clamp(p.orbit.far / 194))),
          shade: { middle: [0, 5, 0], reach: 21.5 },
          lamps: 0.25 + 0.75 * warm, wave: [...p.heart, p.wave.far >= p.far ? 1e6 : p.wave.far],
          tone: [p.wave.edge, p.over, 0.3, 0.9], air: [...light(p.air, 1), p.R],
          light: p.light.tex, mess: p.mess.tex, batches: [...p.globes, p.batch, ...(p.gone ? [p.gone] : [])], crew: p.people,
        })),
        { ...center.world, size: SUN, sun: KEY, color: day, light: R.open, mess: R.open, shade: { middle: [0, 16, 0], reach: 19 } },
        ...(project?.shown ? [{
          at: project.at, turn: project.turn, size: project.size, sun: sunOf(project), color: times(day, 1.16),
          shade: { middle: [0, 7, 0], reach: 21.5 },
          lamps: 0.25 + 0.75 * warm, wave: [0, 0, 0, 1e6], tone: [0, project.over, 0.3, 0.9], air: [...light(project.air, 1), project.R],
          light: project.light.tex, mess: project.light.tex, batches: project.batches, crew: project.people,
        }] : []),
        ...(extra.worlds ?? []),
      ],
      open: { sun: KEY, color: times(day, 0.3) },
      free: [...space.batches, sparks.batch, ...(ship.batch.shown ? [ship.batch] : [])],
      orbits: extra.points ? [] : space.lines(mix(0.8, 1, warm)).filter((_, i) => i < OWN || project?.shown),
      hot: times(burns[0], mix(1.55, 1.8, warm)), glow: times(burns[1], mix(1.02, 1.3, warm)),
      halos: [
        ...planets.map((p) => ({ at: p.at, size: p.R * p.size, color: light(p.air, mix(0.5, 0.8, warm) * (1 + p.over * 0.9 + p.wave.edge * 0.6)) })),
        ...(project?.shown ? [{ at: project.at, size: project.R * project.size, color: light(project.air, 0.9 * (1 + project.over * 0.9 + project.state.hop * 0.6)) }] : []),
        { at: [0, 0, 0], size: mix(96, 124, warm), color: times(burns[3], burn * 1.1 + c.flash * 0.9), kind: 1 },
        ...(c.plus > 0.02 ? [{ at: center.plus, size: 17 + c.over * 4, color: light('#c9f55c', 0.5 * c.plus), kind: 2 }] : []),
        ...ship.halos(),
      ],
      galaxy: GALAXY,
      plates,
      points: points.slice(0, 4),
      focus: { far: far + s.focus, much: s.blur, most: 7, all: state.blur },
      grade: { exposure: 1.04 * (1 - state.dim * 0.62), color: 1.14 - state.dim * 0.25, glow: 0.38 - 0.19 * close, corners: 0.6 },
      fade: [...state.fadeColor, state.fade],
      veil: state.veil,
      reach: 1.1,
    }
  }
  function paint() {
    ;({ view, back, drawn } = R.draw(scene()))
  }
  /** Upright screens are narrow: there the lens is wider, so that the system still fits. */
  const wide = () => {
    const a = box.width / Math.max(1, box.height)
    return (Math.PI / 180) * (a < 1 ? mix(1.42, 1, clamp((a - 0.45) / 0.55)) : 1)
  }

  // ---- Every picture, and no more than needed -----------------------------------------------------------------------------
  let last = 0,
    idle = 0,
    slow = 0,
    sum = 0,
    count = 0,
    handle = 0,
    awake = false,
    warming = null,
    making = worlds(),
    best = 0, // the finest level that is still allowed
    trust = 0 // for how many pictures nobody has to look again
  /** Makes what is left to make. Returns whether everything is there. */
  function make(ms) {
    const end = performance.now() + ms
    while (making && performance.now() < end)
      if (making.next().done) making = null
    return !making
  }
  /**
   * Before the first picture: the graphics card draws the whole system a few times where nobody sees it, and the time it
   * needs says how fine the picture may be.
   */
  function wake() {
    const goal = camera.now
    camera.now = settle(camera.goal)
    let ms = R.measure(scene())
    if (ms > 120) {
      R.begin(R.levels.length - 1)
      ms = R.measure(scene())
      if (ms > 80) return tire()
    }
    camera.now = goal
    const fits = [5, 10, 20, 38].findIndex((most) => ms < most)
    R.begin(phone ? (ms < 4 ? 1 : ms < 9 ? 2 : ms < 20 ? 3 : 4) : fits < 0 ? 4 : fits)
    state.power = ms
    warming = { since: performance.now(), good: 0 }
  }
  /** Too slow for this computer, even with the least of everything. A still picture is better then. */
  function tire() {
    state.tired = true
    stop()
    tell('tired')
  }
  /**
   * The browser has things to prepare, too. The system comes as soon as one picture follows the other and every planet
   * has its light. Until then the page shows a picture of it, so there is no hurry.
   */
  function warmUp(real) {
    line.work(6)
    paint()
    warming.good = real < 0.02 ? warming.good + 1 : 0
    const ready = warming.good > 3 && planets.every((p) => p.mess.lit)
    if (!ready && performance.now() - warming.since < 1500) return
    warming = null
    awake = true
    tell('awake')
  }
  /**
   * Finer when everything is easy, and quickly less when it gets slow. But only when it is the star system that is slow:
   * if the browser or something else on the computer needs the time, a coarser picture would not help anybody.
   */
  function watch(real) {
    if (trust > 0) return trust--
    count++
    sum += real
    if (real > 0.026) slow++
    if (count === 30 && slow > 15) {
      if (R.measure(scene(), 2) < (sum / count) * 400) {
        trust = 240
        count = slow = sum = 0
        return
      }
      if (R.level === R.levels.length - 1 && sum / count > 0.11) return tire()
      const down = sum / count > 0.048 ? 2 : 1
      R.level = Math.min(R.levels.length - 1, R.level + down)
      best = R.level
      tell('level', R.level)
      count = slow = sum = 0
    } else if (count >= 110) {
      if (!slow && R.level > best && !phone) {
        // One try. When it is too much, the step back is the last one.
        R.level--
        best = R.level
        tell('level', R.level)
      }
      count = slow = sum = 0
    }
  }
  function loop(now) {
    if (!state.running) return
    handle = requestAnimationFrame(loop)
    if (!awake) {
      if (warming) warmUp((now - last) / 1000)
      // On a phone longer steps save a second. Elsewhere they only make the browser wait.
      else if (make(phone ? 28 : 12) && kit.ready()) wake()
      last = now
      return
    }
    // Behind a window it needs fewer pictures.
    if (state.lazy && ++idle % state.lazy) return
    const real = Math.max(0, now - last) / 1000
    last = now
    if (real > 0.4) {
      // The page was in the background.
      frame(0.016)
      return
    }
    frame(Math.min(real, 0.05))
    if (state.clock > 0.6 && !state.lazy && document.hasFocus()) watch(real)
  }
  function resize() {
    box = R.resize()
    if (!state.running && awake) paint()
  }
  function start() {
    if (state.running || state.tired) return
    state.running = true
    last = performance.now()
    handle = requestAnimationFrame(loop)
  }
  function stop() {
    state.running = false
    cancelAnimationFrame(handle)
  }

  /** What is under the pointer: a planet, the project, or what is in the middle, whatever is closest to the eye. */
  function under(x, y) {
    let best = {},
      low = 1e9
    const spot = (at, size, it) => {
      const s = where(at)
      if (!s || s[2] > low) return
      if (Math.hypot(s[0] - x, s[1] - y) < Math.max(22, sizeOf(size, s[2]))) {
        low = s[2]
        best = it
      }
    }
    for (const p of planets) spot(add(p.at, [0, 2 * p.size, 0]), p.R * 1.2 * p.size, { planet: p.i })
    if (project?.shown) spot(add(project.at, [0, 4 * project.size, 0]), project.R * 1.3 * project.size, { project: true })
    const it = center.state.goal ? { center: true } : { plus: true }
    spot([0, 0, 0], center.BALL * SUN, it)
    spot([0, 17 * SUN, 0], 7 * SUN, it)
    return best
  }
  /** The Bit at this place, for whoever wants to tickle one. */
  function bitAt(x, y) {
    let best = null,
      low = 26
    for (const p of planets) {
      if (p.close < 0.5) continue
      for (const b of p.people.bits) {
        const s = where(there(p, [b.x, b.y + 0.8, b.z]))
        const d = s ? Math.hypot(s[0] - x, s[1] - y) : 1e9
        if (d < low) {
          low = d
          best = { p, b }
        }
      }
    }
    return best
  }

  resize()
  // Without movement there is no first second to hide something in.
  if (calm) {
    make(1e9)
    line.work(1e9)
    wake()
    warming = null
    awake = true
    while (!sheet.done) sheet.sew(50)
  }
  return {
    R, state, camera, planets, bodies, OWN, center, space, ship, crews, sparks, plates, talk, sheet, extra,
    on, tell, look, blendShot, settle, there, solve, solveAll, order, reset, ignite, darken, party, tone, say, head, part,
    start, stop, tire, resize, frame, still, where, sizeOf, ray, under, bitAt,
    get box() {
      return box
    },
    /** The world of the project, as soon as all planets are made. */
    get project() {
      return project
    },
    get drawn() {
      return drawn
    },
    get eye() {
      return eye
    },
    get awake() {
      return awake
    },
  }
}
