/**
 * The star system as one thing: it moves the camera and the planets, lets order run over them and keeps the picture
 * smooth. The page only tells it what to show.
 */
Fl.stage = (canvas, layer, { calm = false, phone = false } = {}) => {
  const M = Fl.math
  const { mix, mix3, clamp, smooth, ease, inOut, light, add, sub, times, unit } = M
  const R = Fl.renderer(canvas)
  if (!R) return null
  const kit = R.kit
  // The best guess until the graphics card is measured.
  R.level = phone ? 3 : 1
  Fl.boxes.coarse = phone ? 1.4 : 1

  /** Where the planets are, one after the other around the middle. */
  const PLACES = [[-42, 2, 16], [-36, 9, -44], [17, 13, -60], [55, 9, -20], [37, -9, 38], [-5, -12, 52]]
  // The part of a planet that has light of its own: what stands on top of it.
  const room = { min: [-13.6, 3, -13.6], size: [27.2, 26, 27.2], cell: phone ? 1 : 0.6 }
  const sheet = Fl.bits.sheet(kit, Fl.team),
    crews = Fl.crew(kit, sheet),
    sparks = Fl.sparks(kit),
    plates = Fl.signs.plates(kit),
    center = Fl.center(kit, R, room, { sparks }),
    space = Fl.space(kit, R, PLACES, { phone }),
    ship = Fl.ship(kit, R)
  const planets = [],
    line = Fl.volume.line
  // Without movement the first picture has to be right, so there the page waits for its light.
  if (!calm) line.open()
  const FROM = -2
  /** One planet after the other, so that the page stays awake while they are made. */
  function* worlds() {
    for (const [i, plan] of Fl.plans.entries()) {
      const p = Fl.planet.make(kit, plan, { phone })
      yield
      Object.assign(p, {
        i, home: PLACES[i], at: [...PLACES[i]],
        people: crews.group(p),
        light: Fl.volume(kit, room),
        mess: Fl.volume(kit, room),
        // How far order has come. With `runs` somebody has started it, otherwise it goes where the page wants it.
        wave: { far: FROM, goal: FROM, runs: false, edge: 0 },
        over: 0, // how much somebody points at it
        pointed: false,
        solved: false,
        counted: 0, // whether the project knows about it
      })
      p.batch.clock = FROM
      if (p.gone) p.gone.clock = FROM
      // What one sees first comes first.
      p.mess.light([p.before], p.cold)
      planets.push(p)
      yield
    }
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
  /** A shot with `on` belongs to a planet and goes along with it. */
  const settle = (shot) => {
    const s = { ...base, ...shot }
    return s.on == null || !planets[s.on] ? s : { ...s, at: add(planets[s.on].at, s.at), on: null }
  }
  /**
   * Between two shots. With `wide` the camera flies out on the way, as far as it is from one to the other, so that one
   * sees where one goes and never comes too close to anything.
   */
  function blendShot(one, other, t, wide = 0) {
    const a = settle(one),
      b = settle(other)
    const s = { at: mix3(a.at, b.at, t), shift: [mix(a.shift[0], b.shift[0], t), mix(a.shift[1], b.shift[1], t)] }
    for (const f of fields) s[f] = mix(a[f], b[f], t)
    s.far = Math.exp(mix(Math.log(a.far), Math.log(b.far), t))
    if (wide) {
      const way = Math.hypot(...sub(a.at, b.at)),
        k = Math.sin(t * Math.PI) * clamp(way / 70) * wide
      s.far *= 1 + k * 0.85
      s.pitch += k * 0.2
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
    for (let i = 0; i < 2; i++) {
      c.turnBy[i] = ease(c.turnBy[i], c.turnGoal[i], 7, dt)
      c.look[i] = ease(c.look[i], c.lookGoal[i], 3, dt)
    }
    c.zoom = ease(c.zoom, c.zoomGoal, 6, dt)
  }
  function eyeOf(s) {
    const yaw = s.yaw + camera.turnBy[0] + camera.look[0] * 0.06,
      pitch = clamp(s.pitch + camera.turnBy[1] - camera.look[1] * 0.035, -0.3, 1.5),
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
  const close = () => smooth(118, 84, camera.now.far)
  const head = (p, b, more = 0.35) => add(p.at, p.people.head(b, more + close() * 1.15))
  /** Somebody on a planet says something. */
  const say = (i, who, text, more) => {
    const p = planets[i],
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
      p.counted = p.solved ? p.counted : smooth(0.75, 1, part(p))
    }
  }
  const pulses = []
  /** A planet has everything in its place. The project hears about it: light runs to the middle, and one more part is done. */
  function done(p) {
    if (p.solved && !p.counted) {
      if (calm || !state.running) p.counted = 1
      else pulses.push({ p, age: 0, seconds: 1.15 })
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
    const h = add(p.at, p.heart)
    sparks.burst(...h, ['#d1fe69', '#ffffff', '#79e2c1', '#ffd98a'], { count: 90, speed: 13, up: 2, life: 1.3, glow: 0.9, size: 0.3, fall: 3 })
  }
  /** How far order has come, from 0 to 1. It can go back as well. Solved planets stay as they are. */
  function order(i, much) {
    const p = planets[i]
    if (p && !p.solved) p.wave.goal = much >= 1 ? p.far : mix(FROM, p.far, Math.max(0, much))
  }
  /** Back to the beginning, at once. */
  function reset() {
    for (const p of planets) {
      p.solved = false
      p.counted = 0
      p.wave.far = p.wave.goal = FROM
      p.wave.runs = false
    }
    pulses.length = 0
    center.state.goal = 0
    center.clear()
  }

  // ---- The project in the middle ----------------------------------------------------------------------------------------
  /** The visitor has created a project: a star lights up in the middle, and all planets go around it from now on. */
  function ignite(project, { now } = {}) {
    const p = center.make(project),
      c = center.state
    c.goal = 1
    c.since = 0
    if (now || calm) c.lit = 1
    else {
      c.flash = 1
      sparks.ring([0, 0, 0], { far: 120, seconds: 2 })
      sparks.ring([0, 0, 0], { far: 70, seconds: 1.3, colors: ['#ffffff', '#ffd98a'], size: 1.2, tilt: M.turn([1, 0, 0.3], 0.5) })
      sparks.burst(0, 0, 0, ['#ffd98a', '#ffffff', '#ffb45c', '#d1fe69'], { count: 190, speed: 34, life: 1.8, glow: 1, size: 0.6, fall: 0, drag: 1.3 })
    }
    return p
  }
  function darken(now) {
    center.state.goal = 0
    if (now || calm) center.state.lit = 0
  }
  /** Fireworks around the project, and everybody is glad. */
  function party(rockets = 12) {
    if (calm) return
    const tones = ['#d1fe69', '#79e2c1', '#ff9a72', '#c6a7ff', '#ffd45c', '#ffffff'],
      r = Math.random
    center.state.flash = 1
    sparks.ring([0, 0, 0], { far: 110, seconds: 2.2, colors: tones })
    for (let i = 0; i < rockets; i++)
      setTimeout(
        () => {
          if (!state.running) return
          const a = r() * 6.28,
            far = 22 + r() * 26
          sparks.firework([Math.sin(a) * 9, center.FLOOR + 2, Math.cos(a) * 6], [Math.sin(a) * far, 20 + r() * 20, Math.cos(a) * far * 0.6 - 8], [tones[i % 6], tones[(i + 2) % 6], '#fff8d8'])
        },
        200 + i * 290,
      )
    for (const p of planets) for (const b of p.people.bits) b.mood = state.seconds + 5
  }

  // ---- One picture --------------------------------------------------------------------------------------------------------
  function movePlanets(dt) {
    const t = state.seconds
    for (const p of planets) {
      // Each one sways on its way, slowly enough that nobody gets lost.
      const c = space.circles[p.i],
        at = c.at(calm ? 0 : Math.sin(t * 0.085 + p.i * 1.9) * (2.4 / c.far))
      p.at = [at[0], at[1] + (calm ? 0 : Math.sin(t * 0.37 + p.i * 2.2) * 0.5), at[2]]
      p.over = ease(p.over, p.pointed ? 1 : 0, 10, dt || 1)
      for (const [g, v] of p.scene.moves?.(t, part(p)) ?? []) R.group(g, v)
      p.people.update(t, dt, p.wave.runs || !calm ? p.wave.far : p.wave.goal, calm)
    }
  }
  function things(dt) {
    const t = state.seconds
    sparks.begin()
    sparks.update(dt, t)
    for (let i = pulses.length - 1; i >= 0; i--) {
      const o = pulses[i],
        from = add(o.p.at, [0, o.p.R + 5, 0]),
        to = [0, center.FLOOR + 4, 0]
      o.age += dt
      const u = o.age / o.seconds,
        mid = add(mix3(from, to, 0.5), [0, 15, 0]),
        at = (e) => add(add(times(from, (1 - e) ** 2), times(mid, 2 * e * (1 - e))), times(to, e * e))
      for (let k = 0; k < 26; k++) {
        const e = clamp(smooth(0, 1, u) - k * 0.013 * Math.sin(clamp(u) * Math.PI))
        const q = at(e),
          s = 1.1 * (1 - k / 27)
        sparks.box(q[0], q[1], q[2], s, s, s, k < 2 ? '#ffffff' : k & 1 ? '#d1fe69' : '#79e2c1', { glow: 0.95, turn: M.turn([0.4, 1, 0.2], t * 4 + k) })
      }
      if (u >= 1) {
        pulses.splice(i, 1)
        o.p.counted = 1
        sparks.burst(0, center.FLOOR + 5, 0, ['#d1fe69', '#ffffff', '#ffd98a'], { count: 46, speed: 13, life: 1, glow: 0.9, size: 0.34, fall: 1 })
        center.state.flash = Math.max(center.state.flash, 0.45)
        tell('counted', o.p)
      }
    }
    for (const p of planets) {
      const near = Math.hypot(...sub(p.at, camera.now.at)) < 30 || camera.now.far > 120
      if (!near) continue
      const { scene } = p
      if (scene.beams && part(p) > 0.99)
        scene.beams.forEach((b, i) => {
          const a = add(p.at, b.at),
            to = add(p.at, scene.tower),
            fat = camera.now.far > 120 ? 1.5 : 0.62
          sparks.wire(a, to, t, { rise: 2.4 + (i % 3) * 0.9, color: b.waits ? '#ffa45c' : '#79e2c1', good: 1, phase: i * 0.21, step: camera.now.far > 120 ? 1.5 : 0.8, fat })
        })
      // The rocket leaves a line of smoke.
      const up = scene.fly && part(p) > 0.99 ? scene.fly(t) : 0
      if (up > 0.2 && up < 45 && !calm && Math.random() < 0.5) sparks.smoke(p.at[0] + scene.pad[0], p.at[1] + scene.pad[1] + Math.max(0, up - 3), p.at[2] + scene.pad[2])
    }
    space.update(t, dt, { lit: center.warm, solved: planets.map((p) => smooth(0.72, 1, part(p)) * (center.state.goal ? 1 : 0)), sparks, eye, at: camera.now.at, calm })
    if (ship.state.on > 0.01 || ship.state.goal) ship.draw(sparks, t)
    tell('things', { t, dt, sparks, plates })
    sparks.send()
  }
  /** Small signs over the heads, for who works there with which harness. Only from close by. */
  function signs() {
    plates.start()
    const k = close()
    if (k < 0.02) return
    for (const p of planets) {
      if (Math.hypot(...sub(p.at, camera.now.at)) > 26) continue
      for (const b of p.people.bits) {
        if (b.shown < 1) continue
        const [x, y, z] = add(p.at, p.people.head(b, 0.72))
        plates.add(b.sign, x, y, z, 0.47 * k, 1, Math.sin(state.seconds * 1.4 + b.i) * 0.34)
      }
    }
  }

  /** One picture, or with `blind` only what happens until then. */
  function frame(dt, blind) {
    state.seconds += dt
    state.clock += dt
    if (!sheet.done) sheet.sew(state.clock < 1 ? 2 : 6)
    if (!blind) line.work(calm ? 1e9 : state.clock < 1.5 ? 4 : 6)
    moveWaves(dt)
    center.state.wanted = center.state.project ? planets.reduce((n, p) => n + p.counted, 0) : 0
    center.state.over = ease(center.state.over, state.plusHover ? 1 : 0, 9, dt)
    burns = burns.map((c, i) => c.map((v, k) => ease(v, wanted[i][k], 3, dt || 9)))
    center.update(state.seconds, dt, { calm, yaw: camera.now.yaw })
    movePlanets(dt)
    moveCamera(dt)
    if (state.veilGoal) for (let i = 0; i < 8; i++) state.veil[i] = ease(state.veil[i], state.veilGoal[i], 5, dt || 9)
    const e = eyeOf(camera.now)
    ship.update(state.seconds, dt, {
      eye: e.eye, look: unit(sub(camera.now.at, e.eye)), ray, calm,
      want: state.seat ?? state.pointer ?? [box.width * 0.66, box.height * 0.74],
      size: [box.width, box.height],
    })
    signs()
    things(dt)
    if (!blind) {
      for (const p of planets) p.people.pack(dt)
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
        if (p.solved) p.counted = 1
      }
      pulses.length = 0
      center.state.lit = center.state.goal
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
  const COLD = light('#b4c8ff', 1.5),
    WARM = light('#fff0dc', 1.34),
    GALAXY = { at: [...unit([-0.12, 0.02, -0.99]), 0.16], up: [...unit([0.35, 0.75, 0.55]), 0.8] }
  /** The colors in which the star can burn: the hot and the cool places, its light, and the glow around it. */
  const TONES = { gold: ['#ffe9a0', '#ff8f36', '#ffc678', '#ffb45c'], blue: ['#eefcff', '#3c86ff', '#b4d4ff', '#62a8ff'], violet: ['#fff0ff', '#a957ff', '#e0b8ff', '#b77aff'] }
  let burns = TONES.gold.map((c) => light(c)),
    wanted = burns
  /** Another color for the star, or the one it had. */
  const tone = (name) => (wanted = (TONES[name] ?? TONES.gold).map((c) => light(c)))
  const extra = {}
  function scene() {
    const s = camera.now,
      { far, eye: e } = eyeOf(s),
      c = center.state,
      warm = center.warm
    eye = e
    const points = [...(extra.points ?? [])]
    if (c.flash > 0.01) points.push({ at: [0, center.FLOOR + 3, 0], reach: 80, color: times([2.6, 2.3, 1.5], c.flash) })
    if (ship.state.beam) points.push({ at: ship.state.beam.to, reach: 17, color: light('#d1fe69', 2.2 * ship.state.beam.much) })
    if (c.plus > 0.02) points.push({ at: [0, 0, 0], reach: 26, color: light('#c9f55c', 1.3 * c.plus * (1 + c.over)) })
    const reach = clamp(0.483 * far - 7.9, 15, 104)
    return {
      camera: { eye: e, at: s.at, fov: s.fov * wide(), near: Math.max(1, Math.min(far * 0.12, 26)), far: 1400, shift: s.shift },
      light: {
        sun: KEY, stars: 1, color: mix3(COLD, WARM, warm), warm,
        star: { at: [0, 0, 0], reach: 150, color: times(burns[2], 1.5 * warm) },
        haze: light('#1a2656', 1), thick: 0.0011, above: light('#7f95e0', 0.5), clear: Math.max(200, far - 20), below: light('#4a3a86', 0.42),
        rays: extra.points ? 0 : 0.6 * warm, center: [s.at[0], s.at[1] + 2, s.at[2]], reach,
      },
      seconds: state.seconds,
      room,
      worlds: [
        ...planets.map((p) => ({
          at: p.at, lamps: 0.25 + 0.75 * warm, wave: [...p.heart, p.wave.far >= p.far ? 1e6 : p.wave.far],
          tone: [p.wave.edge, p.over, 0.35, 0.9], air: [...light(p.air, 1), p.R],
          light: p.light.tex, mess: p.mess.tex, batches: p.gone ? [p.batch, p.gone] : [p.batch], crew: p.people,
        })),
        center.world,
      ],
      free: [...space.batches, sparks.batch, ...(ship.batch.shown ? [ship.batch] : []), ...(extra.batches ?? [])],
      hot: times(burns[0], 2.3), glow: times(burns[1], 1.5),
      halos: [
        ...planets.map((p) => ({ at: p.at, size: p.R, color: light(p.air, mix(0.42, 0.8, warm) * (1 + p.over * 0.9 + p.wave.edge * 0.6)) })),
        ...(warm > 0.01 ? [{ at: [0, 0, 0], size: 74, color: times(burns[3], warm + c.flash * 0.9), kind: 1 }] : []),
        ...(c.plus > 0.02 ? [{ at: [0, 0, 0], size: 15 + c.over * 3, color: light('#c9f55c', 0.5 * c.plus), kind: 2 }] : []),
        ...ship.halos(),
      ],
      galaxy: GALAXY,
      plates,
      points: points.slice(0, 4),
      focus: { far: far + s.focus, much: s.blur, most: 7, all: state.blur },
      grade: { exposure: 1.04 * (1 - state.dim * 0.62), color: 1.14 - state.dim * 0.25, glow: 0.38, corners: 0.6 },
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
  /** The browser has things to prepare, too. The flight begins as soon as one picture follows the other. */
  function warmUp(real) {
    paint()
    warming.good = real < 0.02 ? warming.good + 1 : 0
    if (warming.good < 4 && performance.now() - warming.since < 900) return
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
      else if (make(12) && kit.ready()) wake()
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

  /** What is under the pointer: a planet, the plus or the project, whatever is closest to the eye. */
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
    for (const p of planets) spot(add(p.at, [0, 2, 0]), p.R * 1.16, { planet: p.i })
    spot([0, center.state.project ? 4 : 0, 0], center.state.project ? 12 : 8, center.state.project ? { project: true } : { plus: true })
    return best
  }
  /** The Bit at this place, for whoever wants to tickle one. */
  function bitAt(x, y) {
    let best = null,
      low = 26
    for (const p of planets) {
      if (camera.now.far > 120 || Math.hypot(...sub(p.at, camera.now.at)) > 30) continue
      for (const b of p.people.bits) {
        const s = where(add(p.at, [b.x, b.y + 0.8, b.z]))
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
    R, state, camera, planets, center, space, ship, crews, sparks, plates, talk, sheet, extra, PLACES,
    on, tell, look, blendShot, settle, solve, order, reset, ignite, darken, party, tone, say, head, close, part,
    start, stop, tire, resize, frame, still, where, sizeOf, ray, under, bitAt,
    get box() {
      return box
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
