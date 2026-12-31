/**
 * The village as one thing: it knows the time of day, moves the camera, lets the Bits build and keeps the
 * picture smooth. The page only tells it what to show.
 */
Fl.stage = (canvas, layer, { calm = false, phone = false } = {}) => {
  const M = Fl.math
  const { mix, mix3, clamp, smooth, ease, inOut, turn, light, TAU, random } = M
  const R = Fl.renderer(canvas)
  if (!R) return null
  const kit = R.kit,
    r = random(5)
  // The best guess until the graphics card is measured.
  R.level = phone ? 3 : 1

  Fl.boxes.coarse = phone ? 1.4 : 1
  const land = Fl.land.make(),
    town = Fl.village.make(land),
    site = land.site,
    center = [site.x, 0, site.z]
  // The light when everything has its place, and the one before.
  const room = { min: [-34, -5, -36], size: [68, 24, 68], cell: phone ? 1 : 0.72 },
    volume = Fl.volume(kit, room),
    dusk = Fl.volume(kit, room)
  const mess = Fl.mess(kit, land, town),
    ground = Fl.ground(land, mess.before, town.model.list),
    flag = Fl.flag(ground)
  const sheet = Fl.bits.sheet(kit, Fl.team),
    crowd = Fl.crowd(kit, land, sheet, Fl.team),
    sparks = Fl.sparks(kit),
    plates = Fl.signs.plates(kit),
    harness = Fl.harness.make(),
    cranes = Fl.cranes(kit),
    army = Fl.army({ land, ground, mess, phone, team: Fl.team, size: crowd.SIZE, islets: harness.islets }),
    air = Fl.air({ army, ground, phone, tall: crowd.tall })

  const village = Fl.boxes.batch(kit, town.model.list, { turns: 0, arc: 0.12, waits: true }),
    others = Fl.boxes.batch(kit, harness.list, { turns: 0 })

  /** The empty plot: an outline, a sign and a big plus that waits for a project. */
  const PLUS = 15
  const empty = (() => {
    const m = Fl.boxes.model(),
      C = Fl.works.C
    m.at({ x: site.x, z: site.z }, () => {
      for (let i = -5; i <= 5; i++) {
        m.box(i, 0.01, 0, 0.06, 0.03, 9.6, '#9adfff', 'flat', { glow: 0.16 })
        if (Math.abs(i) < 5) m.box(0, 0.01, i, 10, 0.03, 0.06, '#9adfff', 'flat', { glow: 0.16 })
      }
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        m.box(a * 5.2, 0, b * 4.9, 0.24, 1.2, 0.24, C.gold)
        m.box(a * 5.2, 0.42, b * 4.9, 0.27, 0.26, 0.27, C.ink)
      }
      for (const a of [-1, 1]) {
        for (let i = 0; i < 8; i++) m.box(-4.55 + i * 1.3, 0.92, a * 4.9, 1.3, 0.2, 0.08, i & 1 ? C.cream : C.coral)
        for (let i = 0; i < 7; i++) m.box(a * 5.2, 0.92, -4.2 + i * 1.4, 0.08, 0.2, 1.4, i & 1 ? C.cream : C.coral)
      }
      m.disc(0, 0.02, 0, 2.6, 0.24, '#dcd2c6', 'stone')
      m.disc(0, 0.26, 0, 1.9, 0.2, '#efe6da', 'stone')
      m.at({ y: 4.3, group: PLUS }, () => {
        const tones = [C.lime, '#bdeb52', '#d8ff7c']
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.abs(i) < 1 || Math.abs(j) < 1) m.box(i * 0.86, j * 0.86 - 0.43, 0, 0.845, 0.845, 0.86, tones[(i + j + 6) % 3], 'plain', { glow: 0.16 })
      })
    })
    return { batch: Fl.boxes.batch(kit, m.list, { tile: 60, turns: 0 }), list: m.list }
  })()

  const state = {
    seconds: 0,
    clock: 0,
    time: 0,
    timeGoal: 0,
    timeSpeed: 1.4,
    join: 0.72,
    help: 0,
    show: 0,
    wires: 0,
    good: 1,
    plus: 1,
    plusOver: 0,
    dim: 0,
    blur: 0,
    fade: 0,
    fadeColor: [0.03, 0.06, 0.11],
    running: false,
    building: null,
    project: null,
    signs: 0,
    halt: false,
    tired: false,
    light: null,
    glad: 0, // until when everybody jumps
    // The dark behind the words: left, right, top, bottom, everywhere, where the top and the bottom end, and where
    // the words at the side begin.
    veil: [0, 0, 0.7, 0, 0, 0.42, 0.5, 0.5],
    veilGoal: null,
  }
  const listeners = {}
  const on = (name, fn) => ((listeners[name] ??= []).push(fn), () => (listeners[name] = listeners[name].filter((f) => f !== fn)))
  const tell = (name, value) => listeners[name]?.forEach((f) => f(value))

  // ---- Camera --------------------------------------------------------------------------------------------------
  const base = { at: [4, 1, -2], yaw: -0.42, pitch: 0.34, far: 96, fov: 30, shift: [0, -0.2], blur: 3, focus: 0 }
  const camera = { now: { ...base }, goal: { ...base }, speed: 2.2, tween: null, turnBy: [0, 0], turnGoal: [0, 0], look: [0, 0], lookGoal: [0, 0], zoom: 1, zoomGoal: 1 }
  const fields = ['yaw', 'pitch', 'far', 'fov', 'blur', 'focus']
  /** Between two shots. What a shot leaves out is as in `base`. */
  const blendShot = (one, other, t) => {
    const a = { ...base, ...one },
      b = { ...base, ...other }
    const s = { at: mix3(a.at, b.at, t), shift: [mix(a.shift[0], b.shift[0], t), mix(a.shift[1], b.shift[1], t)] }
    for (const f of fields) s[f] = f === 'far' ? Math.exp(mix(Math.log(a.far), Math.log(b.far), t)) : mix(a[f], b[f], t)
    return s
  }
  /** Where to look from. With `seconds` it is a slow flight, otherwise the camera follows softly. */
  function look(shot, { seconds = 0, cut = false, speed = 2.2 } = {}) {
    const goal = { ...base, ...shot }
    camera.goal = goal
    camera.speed = speed
    if (cut || calm) {
      camera.now = { ...goal }
      camera.tween = null
    } else camera.tween = seconds ? { from: { ...camera.now }, to: goal, start: state.seconds, seconds } : null
  }
  function moveCamera(dt) {
    const c = camera
    if (c.tween) {
      const t = clamp((state.seconds - c.tween.start) / c.tween.seconds)
      c.now = blendShot(c.tween.from, c.tween.to, inOut(t))
      if (t >= 1) c.tween = null
    } else c.now = blendShot(c.now, c.goal, 1 - Math.exp(-c.speed * dt))
    for (let i = 0; i < 2; i++) {
      c.turnBy[i] = ease(c.turnBy[i], c.turnGoal[i], 7, dt)
      c.look[i] = ease(c.look[i], c.lookGoal[i], 3, dt)
    }
    c.zoom = ease(c.zoom, c.zoomGoal, 6, dt)
  }
  function eyeOf(s) {
    const yaw = s.yaw + camera.turnBy[0] + camera.look[0] * 0.05,
      pitch = clamp(s.pitch + camera.turnBy[1] - camera.look[1] * 0.025, 0.02, 1.5),
      far = s.far * camera.zoom
    return { yaw, pitch, far, eye: [s.at[0] + Math.sin(yaw) * Math.cos(pitch) * far, s.at[1] + Math.sin(pitch) * far, s.at[2] + Math.cos(yaw) * Math.cos(pitch) * far] }
  }

  // ---- Positions on the screen ---------------------------------------------------------------------------------
  let view = null,
    box = { width: 1, height: 1 }
  const where = (p) => {
    if (!view || !p) return null
    const [x, y, w] = M.project(view, p)
    if (w < 1 || Math.abs(x) > 1.25 || Math.abs(y) > 1.25) return null
    return [(x * 0.5 + 0.5) * box.width, (0.5 - y * 0.5) * box.height, w]
  }
  where.size = () => [box.width, box.height]
  const talk = Fl.talk(layer, where)
  const head = (b, more = 0.24) => [b.x, b.y + b.fall + b.jump + crowd.tall(b) + more, b.z]

  // ---- The wave ------------------------------------------------------------------------------------------------
  // How far order has come, counted from the plot. Until there is a project it is only the plot itself.
  const NEAR = 7.6,
    FAR = 96
  // `runs` is a wave that somebody has started. Otherwise it goes where the page wants it, there and back.
  const wave = { far: NEAR, goal: NEAR, ring: 0, runs: false }
  function moveWave(dt) {
    const before = wave.far
    if (wave.runs) {
      wave.far = Math.min(FAR, wave.far + Math.min(33, 7 + (wave.far - NEAR) * 0.95) * dt)
      if (wave.far >= FAR) wave.runs = false
    } else {
      wave.far = calm ? wave.goal : ease(wave.far, wave.goal, 5, dt)
      if (Math.abs(wave.far - wave.goal) < 0.3) wave.far = wave.goal
    }
    wave.ring = ease(wave.ring, wave.runs || Math.abs(wave.far - before) > dt * 1.5 || (wave.far > NEAR + 3 && wave.far < 74) ? 1 : 0, 6, dt)
    if (wave.far >= FAR && before < FAR) tell('united')
    const over = wave.far >= FAR
    ground.far = over ? 1e6 : wave.far
    village.clock = over ? 1e6 : wave.far
    mess.batch.clock = wave.far
    mess.batch.shown = !over
    mess.move(R, over ? 1e6 : wave.far, turn([0, 0, 1], state.seconds * 0.5), town.sails)
  }
  const fog = () => 1 - smooth(40, FAR - 4, wave.far)
  /** The project is there. From it the wave runs over the island and puts everything where it belongs. */
  function unite(now) {
    wave.goal = FAR
    if (now) wave.far = Math.max(wave.far, calm ? FAR : FAR - 0.01)
    wave.runs = wave.far < FAR
  }
  /** Back to the field where nobody agrees, at once. */
  function reset() {
    wave.far = wave.goal = NEAR
    wave.runs = false
  }
  /** How far order has come, from 0 to 1. It can go back as well. */
  function order(part) {
    wave.goal = part >= 1 ? FAR : mix(NEAR, 74, Math.max(0, part))
  }

  // ---- The flag of the visitor ---------------------------------------------------------------------------------
  // `at` leads the flag, and `air` is the hand in the sky.
  const pointer = { at: null, place: null, air: null }
  /** Where a line from the eye through this point of the screen goes. */
  function ray(x, y) {
    if (!back) return null
    const u = (x / box.width) * 2 - 1,
      v = 1 - (y / box.height) * 2,
      far = [0, 1, 2, 3].map((i) => back[i] * u + back[4 + i] * v + back[8 + i] + back[12 + i])
    return M.unit([far[0] / far[3] - lastEye[0], far[1] / far[3] - lastEye[1], far[2] / far[3] - lastEye[2]])
  }
  /** The place on the ground below this point of the screen. */
  function floor(x, y) {
    const d = ray(x, y)
    if (!d) return null
    const far = d[1] < -0.01 ? Math.min((0.5 - lastEye[1]) / d[1], 260) : 260
    return [lastEye[0] + d[0] * far, lastEye[2] + d[2] * far]
  }
  /** Whether this point of the screen is on the word in the sky. */
  const overAir = (x, y) => air.over(lastEye, ray(x, y))
  function leads(dt) {
    const t = state.seconds
    if (state.gather) flag.to(...state.gather)
    else if (pointer.at) {
      const p = floor(...pointer.at)
      if (p) flag.to(...p)
    } else if (pointer.place) flag.to(...pointer.place)
    // Nobody has pointed anywhere yet, so it goes for a walk.
    else if (!calm) flag.to(-3.5 + Math.sin(t * 0.3) * 12, 7.4 + Math.sin(t * 0.67 + 1) * 4.4)
    flag.update(dt)
  }

  const trouble = Fl.trouble({ army, crowd, ground, mess, talk, sparks, state, wave, flag, land, where, head }, { phone, calm })

  // ---- Roofs in another color ----------------------------------------------------------------------------------
  const roof = { next: [0, 0, 0, 0], was: [0, 0, 0, 0] }
  /** From the project a new color runs over all roofs of the village. Without one they get their own colors back. */
  function roofs(hex) {
    if (roof.next[3]) roof.was = roof.next[0] < 0 ? [0, 0, 0, 0] : [...roof.next.slice(0, 3), 1]
    roof.next = [...(hex ? light(hex, 1) : [-1, 0, 0]), calm ? 120 : 1]
  }
  function moveRoofs(dt) {
    if (!roof.next[3]) return
    roof.next[3] += dt * (12 + roof.next[3] * 0.5)
    if (roof.next[3] < 70) return
    roof.was = roof.next[0] < 0 ? [0, 0, 0, 0] : [...roof.next.slice(0, 3), 1]
    roof.next = [0, 0, 0, 0]
  }

  // ---- Light in small steps ------------------------------------------------------------------------------------
  let job = null
  function* first() {
    yield* dusk.work([mess.before], [])
    yield* volume.work([town.model.list], town.lamps)
  }
  function relight(work, all = false) {
    job = volume.work([town.model.list, work?.list ?? []], [...town.lamps, ...(work?.lamps ?? [])])
    if (all) {
      for (const _ of job) void _
      job = null
    }
  }

  // ---- The building site ---------------------------------------------------------------------------------------
  const ring = [],
    piles = [],
    front = (c) => c.z >= -1 && c.z <= 2 && c.x >= 4 && c.x <= 17
  {
    // Nobody stands in front of the sign with the name.
    const free = crowd.open.filter((c) => !front(c) && land.near.some(([dx, dz]) => land.tile(c.x + dx, c.z + dz)?.site))
    const sectors = 10
    for (let i = 0; i < sectors; i++) {
      const cells = free.filter((c) => {
        const a = Math.atan2(c.z + 0.5 - site.z, c.x + 0.5 - site.x)
        return Math.floor(((a + TAU) % TAU) / (TAU / sectors)) === i
      })
      if (!cells.length) continue
      crowd.way('ring' + ring.length, cells, front)
      const m = cells.reduce((s, c) => [s[0] + c.x + 0.5, s[1] + c.z + 0.5], [0, 0]).map((v) => v / cells.length)
      ring.push({ name: 'ring' + ring.length, cells, at: [m[0], 1.4, m[1]] })
    }
    for (const [x, z] of [[1, -12], [1, 0], [19, 2], [19, -13], [-6, 0], [11, -14], [1, -5]]) {
      const c = land.tile(x, z)
      if (!c?.free) continue
      crowd.way('pile' + piles.length, [c], front)
      piles.push({ name: 'pile' + piles.length, x: x + 0.5, z: z + 0.5, y: crowd.height(c), left: 1 })
    }
  }
  const colorsOf = (work) => {
    const count = {}
    for (const b of work.list) count[b.hex] = (count[b.hex] ?? 0) + 1
    return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 14).map((e) => e[0])
  }
  /** Who works with which harness: many with ones that do not exist yet. */
  const signOf = (i) => (i % 5 < 2 ? 3 + ((i * 3 + (i >> 2)) % Fl.signs.free.length) : [0, 1, 2, 1, 0, 2, 0, 1][(i >> 1) % 8])

  function carry(b) {
    const s = state.building
    if (!s || s.over) return crowd.stroll(b)
    const pile = piles[Math.floor(r() * piles.length)]
    crowd.send(b, pile.name, 6.6 + r() * 2.4, () => {
      if (state.building !== s || s.over) return crowd.stroll(b)
      b.load = s.colors[Math.floor(r() * s.colors.length)]
      const slot = ring[Math.floor(r() * ring.length)]
      crowd.send(b, slot.name, 5.6 + r() * 2.2, () => {
        if (b.load) {
          b.load = null
          b.hop = 0.9
          if (state.building === s && !s.over) sparks.burst(b.x, b.y + 1.6, b.z, [s.colors[0], '#ffffff'], { count: 5, speed: 2.4, size: 0.12, life: 0.5, glow: 0.2 })
        }
        carry(b)
      })
    })
  }
  function hammer(b, slot) {
    const s = state.building
    crowd.send(b, slot.name, 7 + r() * 2.4, () => {
      if (state.building !== s || s.over) return crowd.stroll(b)
      b.mode = 'hammer'
      b.look = [site.x, site.z]
    })
  }

  /**
   * Builds a project. Boxes fly from the Bits to their places, from the floor to the roof. With `now` it simply
   * stands there.
   */
  function build({ name, idea = '', kind, rules = [], seconds = 9, now = false, quiet = false, own = false }) {
    if (state.project) clear()
    const type = kind ? Fl.works.list.find((w) => w.id === kind) : Fl.works.choose(name, idea)
    const work = Fl.works.make(type, name)
    const high = work.high
    const slots = ring.map((s) => s.at)
    for (const b of work.list) {
      const up = clamp(b.y / high)
      b.start = 0.7 + (Math.pow(up, 0.85) * 0.86 + r() * 0.13) * (seconds - 1.6)
      b.needs = 0.6 + r() * 0.3
      const a = Math.atan2(b.z - site.z, b.x - site.x) + (r() - 0.5) * 1.5
      let best = slots[0],
        low = 9
      for (const s of slots) {
        const d = Math.abs(((Math.atan2(s[2] - site.z, s[0] - site.x) - a + Math.PI * 3) % TAU) - Math.PI)
        if (d < low) {
          low = d
          best = s
        }
      }
      b.from = [best[0] + (r() - 0.5) * 2, 1.3 + r() * 0.5, best[2] + (r() - 0.5) * 2]
    }
    const batch = Fl.boxes.batch(kit, work.list, { tile: 80, arc: 3.4, turns: 1 })
    batch.clock = now ? 1e6 : 0
    for (let g = 2; g < 15; g++) R.group(g, {})
    const project = { name, idea, type, work, batch, rules, since: state.seconds, start: state.seconds, done: now, quiet, own, seconds, total: work.list.length, fly: 0 }
    state.project = project
    if (now) {
      relight(work)
      return project
    }
    const s = (state.building = { project, colors: colorsOf(work), over: false, next: 1.4, called: 0 })
    state.colors = s.colors
    cranes.up = true
    crowd.avoid = front
    state.signs = 0
    // Everybody has something to do: some hammer, most carry, some come down from the airships.
    const bits = crowd.bits
    bits.forEach((b, i) => {
      b.sign = signOf(i)
      b.look = [site.x, site.z]
      b.wave = false
      if (b.act) return
      // Enough hands for the work. The others go on with their day and look over the fence.
      if (i % 9 > 4) return
      if (i % 9 === 1) hammer(b, ring[(i >> 2) % ring.length])
      else if (i % 9 === 4 && i % 2 && !calm) {
        b.shown = 0
        s.later ??= []
        s.later.push({ b, at: 1 + s.later.length * 0.26 })
      } else carry(b)
    })
    if (!quiet) {
      lines(Fl.lines.start, 3)
      // Day and night go by while they build.
      if (!calm) s.days = { from: state.time, to: 5 + 1.95 }
    }
    tell('start', project)
    return project
  }
  function lines(list, n = 1) {
    let left = n
    for (let i = 0; i < 40 && left; i++) {
      const b = crowd.bits[Math.floor(r() * crowd.bits.length)]
      if (!b?.shown || b.fall > 0.5) continue
      if (talk.say(() => head(b), list[Math.floor(r() * list.length)], { sign: state.building ? b.sign : undefined })) left--
    }
  }
  function speak() {
    const s = state.building,
      p = s.project,
      b = crowd.bits[Math.floor(r() * crowd.bits.length)]
    if (!b?.shown || b.fall > 0.5 || talk.count >= (box.width < 700 ? 2 : 5)) return
    let text
    const k = r(),
      rule = p.rules[Math.floor(r() * p.rules.length)]
    if (k < 0.24) text = p.type.lines[Math.floor(r() * p.type.lines.length)]
    else if (k < 0.33 && rule) text = r() < 0.5 ? `“${short(rule)}” Got it.` : `Remember: ${short(rule)}`
    else if (k < 0.4) text = r() < 0.5 ? `${p.name}? Great name.` : `Who is ${p.name}? Oh. The building.`
    else if (k < 0.52 && b.sign > 2) text = Fl.lines.free[Math.floor(r() * Fl.lines.free.length)]
    else if (k < 0.6 && b.sign < 3) text = `${Fl.signs.all[b.sign].file} says: bricks first.`
    else text = Fl.lines.work[Math.floor(r() * Fl.lines.work.length)]
    if (s.said?.includes(text)) return
    if (talk.say(() => head(b), text, { sign: b.sign, ms: 2300 + text.length * 34 })) (s.said ??= []).push(text)
  }
  const short = (t) => (t.length > 34 ? t.slice(0, 32).trimEnd() + '…' : t)

  /** Fireworks behind the project, and everybody is glad. */
  function party(rockets = 9) {
    if (calm) return
    const tones = ['#c9f55c', '#79e2c1', '#ff9a72', '#c6a7ff', '#ffd45c', '#ffffff']
    sparks.burst(site.x, 3, site.z, tones, { count: 170, speed: 17, up: 7, life: 1.9, glow: 0.5, size: 0.3 })
    for (let i = 0; i < rockets; i++)
      setTimeout(() => state.running && sparks.firework(site.x + (r() - 0.5) * 36, site.z - 9 - r() * 14, 11 + r() * 6, [tones[i % 6], tones[(i + 2) % 6], '#fff8d8']), 260 + i * (3000 / rockets))
    state.flash = 1
    state.glad = state.seconds + 5
  }
  function finish() {
    const s = state.building
    if (!s) return
    const p = s.project
    s.over = true
    cranes.up = false
    p.done = true
    p.batch.clock = 1e6
    p.since = state.seconds
    state.building = null
    relight(p.work)
    party()
    if (p.quiet) state.glad = 0
    for (const b of crowd.bits) {
      b.shown = 1
      if (b.act) continue
      b.load = null
      b.then = null
      b.way = null
      b.next = null
      b.mode = 'cheer'
      b.look = [site.x, site.z]
    }
    if (p.type.flight && !calm) p.lift = state.seconds + 2.4
    setTimeout(() => {
      if (p.quiet) return
      lines([...Fl.lines.done, `${p.name} is up!`], box.width < 700 ? 2 : 4)
    }, 500)
    setTimeout(() => {
      if (state.project !== p) return
      for (const b of crowd.bits) if (b.mode === 'cheer') crowd.stroll(b)
    }, 6500)
    tell('done', p)
  }
  function clear() {
    const p = state.project
    if (!p) return
    p.batch.free()
    p.old?.free()
    state.project = null
    state.building = null
    cranes.up = false
    for (let g = 2; g < 15; g++) R.group(g, {})
    for (const b of crowd.bits) {
      b.shown = 1
      b.fall = 0
      if (b.mode !== 'stroll' && !b.act) crowd.stroll(b)
      b.load = null
    }
    relight(null)
  }
  /**
   * The visitor points at a place and wants something else. From there a wave runs through the project: each old
   * brick makes room for a new one. `paint` gets a box and returns its new color, `scale` makes it bigger.
   */
  function change(at, paint, { scale = 1 } = {}) {
    const p = state.project
    if (!p?.done) return
    p.first ??= p.work.list
    const old = p.work.list,
      list = p.first.map((b, i) => {
        const n = { ...b, hex: paint?.(b, i) ?? b.hex }
        if (scale !== 1 && i >= p.work.floor) {
          n.x = site.x + (b.x - site.x) * scale
          n.y = 0.3 + (b.y - 0.3) * scale
          n.z = site.z + (b.z - site.z) * scale
          n.w = b.w * scale
          n.h = b.h * scale
          n.d = b.d * scale
        }
        return n
      })
    for (const l of [old, list])
      for (const b of l) {
        const d = [b.x - at[0], b.y - at[1], b.z - at[2]],
          far = Math.hypot(...d) || 1
        b.start = calm ? 0 : far / 15 + r() * 0.07
        b.needs = 0.42
        b.from = [b.x + (d[0] / far) * 0.9, b.y + (d[1] / far) * 0.9 + 0.2, b.z + (d[2] / far) * 0.9]
      }
    p.batch.free()
    p.old?.free()
    p.old = Fl.boxes.batch(kit, old, { tile: 80, turns: 0 })
    p.old.leaves = true
    p.old.clock = 0
    p.batch = Fl.boxes.batch(kit, list, { tile: 80, arc: 0.25, turns: 0.5 })
    p.batch.clock = 0
    p.takes = Math.max(...list.map((b) => b.start)) + 0.6
    p.scale = scale
    p.work = { ...p.work, list, high: Math.max(...list.map((b) => b.y + b.h / 2)) }
    p.fresh = true
    if (!calm) sparks.burst(...at, [paint?.(old.at(-1), 0) ?? '#d1fe69', '#ffffff'], { count: 46, speed: 8, life: 0.9, glow: 0.6, size: 0.2 })
  }
  /** Where a line from the eye through this point of the screen meets the project. */
  function hit(x, y) {
    const p = state.project
    if (!p || !back) return null
    const eye = lastEye,
      d = ray(x, y)
    let low = 1e9
    for (const b of p.work.list) {
      let from = 0,
        to = low
      for (const [o, k, c, h] of [[eye[0], d[0], b.x, b.w / 2], [eye[1], d[1], b.y, b.h / 2], [eye[2], d[2], b.z, b.d / 2]]) {
        const a = (c - h - o) / k,
          e = (c + h - o) / k
        from = Math.max(from, Math.min(a, e))
        to = Math.min(to, Math.max(a, e))
      }
      if (from < to) low = from
    }
    return low < 1e9 ? [eye[0] + d[0] * low, eye[1] + d[1] * low, eye[2] + d[2] * low] : null
  }

  // ---- One picture ---------------------------------------------------------------------------------------------
  function things(dt) {
    const t = state.seconds
    sparks.begin()
    if (state.clock > 2.4 && !calm && Math.floor(t * 9) !== Math.floor((t - dt) * 9) && town.smoke.length) {
      const [x, y, z] = town.smoke[Math.floor(r() * town.smoke.length)]
      // Right in front of the lens it would only be a big square.
      if (Math.hypot(x - lastEye[0], y - lastEye[1], z - lastEye[2]) > 26) sparks.smoke(x, y, z)
      const p = state.project
      if (p?.done && p.work.smoke.length && r() < 0.5) sparks.smoke(...p.work.smoke[Math.floor(r() * p.work.smoke.length)])
    }
    sparks.update(dt, t)
    const s = state.building,
      flat = { look: 0 }
    for (const people of [crowd.bits, army.list])
      for (const b of people) {
        if (!b.load || b.air || !b.shown || b.near < 0.5) continue
        const y = head(b, 0.18)[1]
        sparks.box(b.x, y, b.z, 0.38, 0.32, 0.36, b.load, flat)
      }
    army.signs(sparks, plates, t, dt, !!state.project)
    air.draw(sparks, t)
    flag.draw(sparks, t)
    Fl.places.move(R, t, dt, wave.far, sparks, plates)
    if (s) for (const b of army.thrown) sparks.toss(head(b, 0.3), [site.x + (r() - 0.5) * 7, 1.4 + r() * s.project.work.high * 0.4, site.z + (r() - 0.5) * 6], s.colors[Math.floor(r() * s.colors.length)])
    for (const b of crowd.bits) {
      if (!b.shown) continue
      if (b.fall > 0.4) {
        // A parachute in the color of its harness.
        const y = b.y + b.fall + 1.3,
          c = Fl.signs.all[b.sign]?.color ?? '#ff9a72',
          x = b.x + (b.sway ?? 0) * 1.6
        sparks.box(x, y + 0.3, b.z, 0.76, 0.22, 0.76, c, { look: 0 })
        sparks.box(x, y + 0.14, b.z, 1.2, 0.2, 0.95, c, { look: 0 })
        sparks.box(x, y + 0.14, b.z, 0.95, 0.18, 1.2, '#fff1cf', { look: 0 })
        for (const a of [-0.45, 0.45]) for (const k of [-0.38, 0.38]) sparks.box(mix(b.x, x + a, 0.55), y - 0.22, b.z + k * 0.55, 0.04, 0.7, 0.04, '#fff6e2')
      }
    }
    if (s) {
      const left = 1 - clamp((state.seconds - s.project.start) / s.project.seconds)
      piles.forEach((p, k) => {
        const n = Math.ceil(left * 9)
        for (let i = 0; i < n; i++) {
          const layer = i < 4 ? 0 : i < 7 ? 1 : 2,
            j = i - [0, 4, 7][layer]
          sparks.box(p.x + 1.1 + (j % 2) * 0.86 - 0.4 + layer * 0.2, p.y + 0.4 + layer * 0.78, p.z + Math.floor(j / 2) * 0.86 - 0.4, 0.8, 0.76, 0.8, s.colors[(i + k * 3) % s.colors.length], { look: 2 })
        }
      })
    }
    if (state.colors) cranes.move(R, dt, t, sparks, state.colors)
    // Wires from the islands to the project.
    if (state.wires > 0.01) {
      const top = [site.x, 4.6, site.z]
      harness.islets.forEach((p, i) => {
        if (i / harness.islets.length > state.wires) return
        const good = p.join > 0.86 && state.good > 0.5
        sparks.wire([p.now[0], p.now[1] + 3.2, p.now[2]], top, t, { rise: 5 + (i % 4) * 1.6, color: good ? '#79e2c1' : '#ffa45c', good: good ? 1 : 0, phase: i * 0.17, fat: clamp(camera.now.far / 84, 1, 1.9) })
      })
    }
    trouble.frame({ t, dt })
    tell('things', { t, dt, sparks, plates })
    sparks.send()
  }
  function signs() {
    plates.start()
    const pop = clamp(state.show)
    if (state.show > 0.5)
      for (const p of harness.islets) plates.add(p.sign, p.now[0] + p.post[0], p.now[1] + p.post[1], p.now[2] + p.post[2], (p.sign < 3 ? 1.5 : 1.25) * pop, 1, Math.sin(state.seconds * 0.9 + p.phase) * 0.35)
    if (state.show > 0.5) for (const s of harness.ships) plates.add(s.sign, s.now[0], s.now[1] + 7.1, s.now[2], 1.35 * pop, 1, Math.sin(state.seconds * 0.8 + s.a) * 0.3)
    if (state.signs > 0.02)
      crowd.bits.forEach((b, i) => {
        // Every other one, so that one still sees the Bits. In front of the name nobody holds up a sign.
        if (i & 1 && !b.fall) return
        if (!b.shown || b.mode === 'stroll' || (b.fall > 0 && b.fall < 0.4) || (!b.fall && Math.abs(b.x - site.x) < 7.5 && b.z > site.z + 5)) return
        const [x, y, z] = head(b, b.load ? 0.75 : 0.34)
        const w = smooth(0, 1, state.signs * 1.6 - (i % 10) * 0.06)
        if (w > 0) plates.add(b.sign, x, y, z, 0.27 * w, 1, Math.sin(state.seconds * 1.6 + i) * 0.4)
      })
  }

  const ids = { most: phone ? 90 : 216 }
  function people() {
    // Bits arrive with their figures: as soon as one is ready, it walks out of a door.
    while (crowd.bits.length < Math.min(sheet.tall.length, ids.most)) {
      const i = crowd.bits.length,
        b = crowd.add(i)
      b.shown = 0
      b.born = Math.max(state.clock, 1.9) + (i % 40) * 0.02
    }
  }

  /** One picture, or with `blind` only what happens until then. */
  function frame(dt, blind) {
    state.seconds += dt
    state.clock += dt
    if (!sheet.done) sheet.sew(state.clock < 2.6 ? 3 : 7)
    people()
    if (job) {
      const end = performance.now() + (state.clock < 2 ? 9 : 5)
      while (performance.now() < end) if (job.next().done) {
        job = null
        break
      }
    }
    for (const b of crowd.bits)
      if (b.born != null) {
        b.shown = M.back(clamp((state.clock - b.born) / 0.45))
        if (state.clock > b.born + 0.5) {
          b.shown = 1
          delete b.born
        }
      }
    moveWave(dt)
    moveRoofs(dt)
    leads(dt)
    if (state.veilGoal) for (let i = 0; i < 8; i++) state.veil[i] = ease(state.veil[i], state.veilGoal[i], 4.5, dt || 9)
    state.show = clamp((state.clock - 1.1) / 1.2)
    const s = state.building
    if (s?.days) {
      const u = clamp((state.seconds - s.project.start) / s.project.seconds)
      state.time = mix(s.days.from, s.days.to, smooth(0, 1, u) * 0.5 + u * 0.5) % 5
      state.timeGoal = 1.95
    } else state.time = Math.abs(state.timeGoal - state.time) < 0.001 ? state.timeGoal : ease(state.time, state.timeGoal, state.timeSpeed, dt)
    if (s) {
      const p = s.project,
        t = state.seconds - p.start
      p.batch.clock = t
      state.help = ease(state.help, 1, 1.1, dt)
      state.signs = ease(state.signs, 1, 1.3, dt)
      if (t > s.next) {
        s.next = t + 0.42 + r() * 0.5
        if (!p.quiet) speak()
      }
      while (s.later?.length && t > s.later[0].at) {
        const { b } = s.later.shift(),
          ships = harness.ships,
          ship = ships[Math.floor(r() * ships.length)],
          slot = ring[Math.floor(r() * ring.length)],
          c = slot.cells[Math.floor(r() * slot.cells.length)]
        b.x = c.x + 0.5 + (r() - 0.5)
        b.z = c.z + 0.5 + (r() - 0.5)
        b.y = crowd.height(c)
        b.cell = c
        b.next = null
        b.sign = ship.sign
        b.shown = 1
        b.fall = 14 + r() * 3
        b.sink = 3.6 + r()
        b.wave = true
        b.mode = 'still'
        b.landed = () => {
          b.wave = false
          b.landed = null
          carry(b)
        }
      }
      const u = clamp(t / p.seconds)
      if (Math.floor(t * 8) !== Math.floor((t - dt) * 8)) tell('progress', { part: u, placed: Math.round(p.total * smooth(0.02, 1, u)), total: p.total, project: p })
      if (t >= p.seconds + 0.5) finish()
    } else {
      state.help = ease(state.help, 0, 0.5, dt)
      if (state.signs > 0.001) state.signs = ease(state.signs, 0, 0.35, dt)
    }
    const p = state.project
    if (p?.done) {
      const t = state.seconds - p.since
      if (p.lift) {
        // A rocket flies a round when it is ready.
        const u = clamp((state.seconds - p.lift) / 7)
        p.fly = u <= 0 ? 0 : Math.sin(u * Math.PI) ** 1.4 * 15
        if (u > 0 && u < 1 && Math.random() < 0.6) sparks.smoke(site.x + (Math.random() - 0.5) * 2, 1 + p.fly * 0.2, site.z + (Math.random() - 0.5) * 2)
        if (u >= 1) {
          p.lift = 0
          p.fly = 0
        }
      }
      const k = p.scale ?? 1
      for (const [g, v] of p.work.moves(t + 0.001, { fly: p.fly })) {
        if (k !== 1) {
          v.pivot = [site.x + (v.pivot[0] - site.x) * k, 0.3 + (v.pivot[1] - 0.3) * k, site.z + (v.pivot[2] - site.z) * k]
          if (v.move) v.move = v.move.map((n) => n * k)
        }
        R.group(g, v)
      }
      if (p.fresh) {
        p.batch.clock += dt
        p.old.clock = p.batch.clock
        if (p.batch.clock > p.takes) {
          p.fresh = false
          p.batch.clock = 1e6
          p.old.free()
          p.old = null
        }
      }
    }
    crowd.update(Math.min(dt, 0.05))
    harness.move(R, state.seconds, state)
    const { yaw } = eyeOf(camera.now)
    army.update(Math.min(dt, 0.05), state.clock, state.seconds, {
      far: wave.far, flag, work: !!s, party: state.seconds < state.glad || (!!p?.done && !p.quiet && state.seconds - p.since < 6.5 && p.since > p.start),
      stay: !!state.gather, colors: s?.colors, yaw, calm,
    })
    air.update(Math.min(dt, 0.05), state.seconds, { eye: lastEye, way: pointer.air && ray(...pointer.air), yaw, now: calm || !state.running })
    state.plus = ease(state.plus, p ? 0 : 1, 6, dt)
    // It calls for the visitor when there is nothing else left to try.
    const calls = state.plusCall ? Math.max(0, Math.sin(state.seconds * 4.4)) : 0
    state.plusOver = ease(state.plusOver, state.plusHover ? 1 : calls, 9, dt)
    R.group(PLUS, {
      move: [0, Math.sin(state.seconds * 1.7) * 0.22 + (state.plusCall ? state.plusOver * 0.8 : 0), 0],
      size: Math.max(0, state.plus * (1 + state.plusOver * 0.16) * clamp((state.clock - 2.2) / 0.5)),
      // It never turns so far that one could not read it.
      turn: turn([0, 1, 0], camera.now.yaw + Math.sin(state.seconds * 0.9) * 0.62),
      pivot: [site.x, 4.3, site.z],
      glow: 1 + state.plusOver * 1.5 + Math.sin(state.seconds * 3) * 0.25,
    })
    empty.batch.shown = !p && state.clock > 1.4
    // Banners are part of both, so the signs begin first.
    signs()
    things(dt)
    moveCamera(dt)
    if (!blind) {
      crowd.pack(dt, yaw, lastEye, camera.now.far < 24 ? camera.now.far * 0.8 : 0, crowd.bits, army.list)
      paint()
      talk.frame()
    }
    tell('frame', { dt, seconds: state.seconds })
  }
  /** A village that stands still: everything is where it would be some seconds later, and there is one picture of it. */
  function still(seconds = 0) {
    const arrive = () => {
      camera.now = { ...camera.goal }
      camera.tween = null
      state.time = state.timeGoal
      wave.far = wave.goal
      wave.runs = false
      frame(0)
    }
    arrive()
    for (let i = 0; i < seconds * 20; i++) frame(0.05, true)
    if (seconds) arrive()
  }

  /** Everything that the graphics card has to know about this picture. */
  function scene() {
    const T = state.light ?? Fl.day.at(state.time)
    const s = camera.now,
      { yaw, pitch, far, eye } = eyeOf(s)
    void yaw
    lastEye = eye
    const near = Math.max(1, far * 0.12)
    const points = [...(extra.points ?? [])]
    if (state.building) {
      const k = 0.7 + Math.sin(state.seconds * 7) * 0.1
      points.push({ at: [site.x, 3 + state.project.batch.clock * 0.5, site.z], reach: 13, color: light('#d1fe69', 0.55 * k) })
    }
    if (state.flash > 0.01) {
      points.push({ at: [site.x, 6, site.z], reach: 40, color: [2.4 * state.flash, 2.6 * state.flash, 1.7 * state.flash] })
      state.flash *= 0.95
    }
    if (!state.project) points.push({ at: [site.x, 4, site.z], reach: 9, color: light('#c9f55c', 0.8 * state.plus * (1 + state.plusOver)) })
    const [size, row] = CLOUDS[R.level]
    return {
      camera: { eye, at: s.at, fov: s.fov * wide(), near, far: 900, shift: s.shift },
      light: {
        sun: Fl.day.sunOf(T), color: T.sun, top: T.top, middle: T.middle, low: T.low, deep: T.deep, above: T.above, below: T.below,
        lamps: T.lamps, stars: T.stars, tilt: Math.sin(pitch) * 0.9 + (s.shift[1] * s.fov) * 0.004, glow: T.glow, haze: T.haze, clear: far + 12, clouds: T.clouds, rays: T.rays,
        center: [s.at[0], 0, s.at[2]], reach: clamp(far * 0.5 + 6, 15, 47),
      },
      seconds: state.seconds,
      volume,
      wave: [site.x, site.z, wave.far, fog()],
      lead: [flag.x, flag.z, flag.reach, flag.on],
      ring: [wave.ring, flag.on * fog(), 0, 0],
      roof: roof.next,
      roofWas: roof.was,
      mess: dusk,
      batches: [village, ...(mess.batch.shown ? [mess.batch] : []), others, cranes.batch, sparks.batch, ...(empty.batch.shown ? [empty.batch] : []), ...(state.project ? [state.project.batch] : []), ...(state.project?.old ? [state.project.old] : []), ...(extra.batches ?? [])],
      things: [crowd, ...(extra.things ?? [])],
      plates,
      points,
      clouds: { y: -34, size, row, much: extra.clouds ?? 1, lit: T.lit, dark: T.dark, at: [s.at[0], 0, s.at[2] - 26] },
      focus: { far: far + s.focus, much: s.blur, most: 7, all: state.blur },
      grade: { exposure: T.exposure * (1 - state.dim * 0.62), color: T.color - state.dim * 0.25, glow: T.bloom, corners: T.corners },
      fade: [...state.fadeColor, state.fade],
      veil: state.veil,
      reach: 0.9,
    }
  }
  function paint() {
    ;({ view, back, drawn } = R.draw(scene()))
  }
  // How wide a column of the clouds is and how many are in a row, for each level.
  const CLOUDS = [[2, 172], [2.4, 146], [3, 118], [3.4, 100], [4.2, 84]]
  let drawn = 0,
    back = null,
    lastEye = [0, 0, 0]
  const extra = {}
  /** Upright screens are narrow: there the lens is wider, so that the village still fits. */
  const wide = () => {
    const a = box.width / Math.max(1, box.height)
    return (Math.PI / 180) * (a < 1 ? mix(1.42, 1, clamp((a - 0.45) / 0.55)) : 1)
  }

  // ---- Every picture, and no more than needed -------------------------------------------------------------------
  let last = 0,
    idle = 0,
    slow = 0,
    sum = 0,
    count = 0,
    handle = 0,
    awake = false,
    best = 0 // the finest level that is still allowed
  /**
   * Before the first picture: the graphics card draws the finished village a few times where nobody sees it, and the
   * time it needs says how fine the picture may be.
   */
  function wake() {
    let ms = R.measure(scene())
    if (ms > 120) {
      R.begin(R.levels.length - 1)
      ms = R.measure(scene())
      if (ms > 80) return tire()
    }
    const fits = [5, 10, 20, 38].findIndex((most) => ms < most)
    R.begin(phone ? (ms < 4 ? 1 : ms < 9 ? 2 : ms < 20 ? 3 : 4) : fits < 0 ? 4 : fits)
    state.power = ms
    warm = { since: performance.now(), good: 0 }
  }
  /** Too slow for this computer, even with the least of everything. A still picture is better then. */
  function tire() {
    state.tired = true
    stop()
    tell('tired')
  }
  let warm = null
  /** The browser has things to prepare, too. The intro begins as soon as one picture follows the other. */
  function settle(real) {
    paint()
    warm.good = real < 0.02 ? warm.good + 1 : 0
    if (warm.good < 4 && performance.now() - warm.since < 900) return
    warm = null
    awake = true
    tell('awake')
  }
  /** Finer when everything is easy, and quickly less when it gets slow. */
  function watch(real) {
    count++
    sum += real
    if (real > 0.026) slow++
    if (count === 30 && slow > 15) {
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
      if (warm) settle((now - last) / 1000)
      else if (kit.ready()) wake()
      last = now
      return
    }
    // Behind a window the village needs fewer pictures.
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

  /** The plus, the Bit or the project under the pointer. There is always a Bit behind the plus, so the plus comes first. */
  function under(x, y) {
    const p = !state.project && where([site.x, 4.2, site.z]),
      q = p && where([site.x, 7.2, site.z])
    if (q && Math.hypot(p[0] - x, p[1] - y) < Math.abs(p[1] - q[1]) * 1.1) return { plus: true }
    let best = null,
      low = 14
    for (const people of [crowd.bits, army.list])
      for (const b of people) {
        if (!b.shown || b.near < 0.5) continue
        const p = where([b.x, b.y + 0.5, b.z])
        if (!p) continue
        const d = Math.hypot(p[0] - x, (p[1] - y) * 0.8)
        if (d < low) {
          low = d
          best = b
        }
      }
    if (best) return { bit: best }
    const at = state.project?.done && hit(x, y)
    return at ? { project: true, at } : {}
  }
  function touch(b) {
    b.hop = 1
    const t = Fl.lines.touch[Math.floor(Math.random() * Fl.lines.touch.length)]
    talk.hush()
    talk.say(() => head(b), t.replace('{who}', b.who.name).replace('{title}', b.who.title), { force: true, ms: 3000 })
  }

  job = first()
  resize()
  // Without movement there is no first second to hide something in.
  if (calm) {
    wake()
    warm = null
    awake = true
  }
  return {
    wave, flag, pointer, ground, mess, air,
    R, state, camera, crowd, army, harness, sparks, plates, talk, land, town, site, extra, volume, center, sheet,
    on, unite, reset, order, roofs, party, look, build, clear, finish, change, start, stop, tire, resize, frame, still, where, under, overAir, touch, lines, head, relight, speak, blendShot, floor,
    get box() {
      return box
    },
    get drawn() {
      return drawn
    },
    get awake() {
      return awake
    },
  }
}
