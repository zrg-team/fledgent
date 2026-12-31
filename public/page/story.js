/**
 * The way through the village while one scrolls. It begins in a field where nobody agrees. Between the chapters
 * "Today" and "One project" order runs over the island, as far as one has scrolled, and back again. After that each
 * chapter has its place, its time of day and its scene. In the middle of a chapter the camera rests.
 */
Fl.story = (stage, { phone, calm }) => {
  const { clamp, smooth, mix, ease } = Fl.math
  const { talk, harness, site, state, extra, army, air, flag, wave } = stage
  const $ = (s) => document.querySelector(s)
  const root = document.documentElement
  const S = Fl.signs.all
  const [tasks, running, memory, skills] = Fl.places.at
  const meet = Fl.meet({ ...stage, calm })
  const desk = Fl.desk(stage.R.kit)
  extra.batches = [desk.batch]

  // Words are at the side, so the picture moves to the other one. In a window that is higher than it is wide, like on a
  // phone, they are below it.
  const upright = matchMedia('(max-width: 700px), (max-width: 1100px) and (max-aspect-ratio: 1/1)')
  let tall = upright.matches
  const shots = {}
  function aim() {
    tall = upright.matches
    const beside = (x, y = -0.02) => (tall ? [0, 0.42] : [x, y]),
      // The small window needs more room than words do.
      raised = (x) => (tall ? [0, 0.6] : [x, 0]),
      big = (n, small) => (tall ? small : n)
    const all = {
      top: { at: [2, 0, 1], yaw: -0.42, pitch: 0.41, far: big(90, 104), fov: 30, shift: [0, tall ? -0.3 : -0.27], blur: 1.6 },
      apart: { at: [-2, 1.4, 5.4], yaw: -0.36, pitch: 0.32, far: big(46, 56), shift: beside(0.36, 0.02), blur: 2.6 },
      together: { at: [2, 0, -2], yaw: -0.3, pitch: 0.42, far: big(112, 128), shift: beside(-0.38), blur: 1.4 },
      tasks: { at: [tasks.x, 3.7, tasks.z], yaw: 0.2, pitch: 0.2, far: big(26, 33), shift: raised(0.46), blur: 4 },
      running: { at: [running.x, 6, running.z], yaw: -0.2, pitch: 0.17, far: big(34, 52), shift: raised(0.46), blur: 3.4 },
      memory: { at: [memory.x, 2.8, memory.z], yaw: -0.4, pitch: 0.26, far: big(23, 30), shift: raised(0.42), blur: 4 },
      skills: { at: [skills.x, 5, skills.z], yaw: 0.52, pitch: 0.22, far: big(32, 46), shift: raised(0.42), blur: 3.4 },
      grow: { at: [skills.x + 1, 4.4, skills.z + 2], yaw: 0.6, pitch: 0.25, far: big(38, 42), fov: 30, shift: beside(-0.42, -0.04), blur: 3.6 },
      // Right above the water: everybody else stands behind them.
      team: { at: [meet.seat(3).x + 0.45, 0.8, meet.seat(3).z], yaw: -0.12, pitch: 0.08, far: big(8.4, 8.6), fov: 30, shift: beside(0.42, -0.2), blur: 4.4 },
      look: { at: [site.x, 5.2, site.z], yaw: 0.34, pitch: 0.26, far: big(46, 56), fov: 30, shift: beside(-0.34, -0.06), blur: 4.4 },
      door: { ...desk.shot, far: 100 },
      home: { ...desk.shot, far: big(249, 262), shift: [0, tall ? -0.08 : -0.31] },
      // What one does in the small window can be seen from here.
      wide: { at: [site.x - 5, 3.4, site.z + 6], yaw: 0.06, pitch: 0.25, far: big(66, 88), fov: 30, shift: raised(0.4), blur: 2.4 },
      // Low over the island, so that the word stands in front of the stars.
      sky: { at: [1, 9, 6], yaw: -0.12, pitch: 0.16, far: big(112, 128), fov: 30, shift: [0, tall ? 0.1 : -0.12], blur: 1 },
      sun: { at: [1, 0, 3], yaw: -0.16, pitch: 0.64, far: big(112, 126), fov: 30, shift: [0, tall ? 0.44 : 0.4], blur: 1 },
    }
    // The chapters keep the same pictures when the window gets another shape.
    for (const k of Object.keys(all)) shots[k] = Object.assign(shots[k] ?? {}, all[k])
  }
  aim()
  // One line per chapter: the section, its picture, the time of day, and what is to be seen. `order` is how far
  // everything has its place, and `at` is where everybody stands as long as nobody leads them somewhere else. With
  // `lift` the camera comes over the roofs.
  const chapters = [
    { id: 'top', shot: shots.top, time: 1, join: 0.5, wires: 0, order: 0 },
    { id: 'apart', shot: shots.apart, time: 1.2, join: 0.2, wires: 0, order: 0, at: [-1.5, 6.4] },
    { id: 'together', shot: shots.together, time: 1.45, join: 1, wires: 1, order: 1, at: [-1, 12] },
    { id: 'see', shot: shots.tasks, time: 1.3, join: 1, wires: 0, order: 1, at: [tasks.x + 1, tasks.z + 7] },
    { id: 'grow', shot: shots.grow, time: 1.8, join: 1, wires: 0, order: 1, at: [-1, -2], gather: true },
    { id: 'team', shot: shots.team, lift: 0.34, time: 1.9, join: 1, wires: 0, order: 1, at: [-9, 4] },
    { id: 'look', shot: shots.look, lift: 0.2, time: 2.3, join: 1, wires: 0, order: 1, at: [site.x, 5] },
    { id: 'home', shot: shots.home, from: shots.door, time: 3.7, join: 1, wires: 0, order: 1 },
    { id: 'film', shot: shots.home, time: 4, join: 1, wires: 0, order: 1 },
    { id: 'faq', shot: shots.home, to: shots.door, time: 4.1, join: 1, wires: 0, order: 1 },
    { id: 'sky', shot: shots.sky, time: 4.3, join: 1, wires: 0, order: 1, at: [1, 10] },
    { id: 'get', shot: shots.sun, time: 5, join: 1, wires: 0, order: 1, at: [2, 7] },
  ]
  for (const c of chapters) {
    c.el = $('#' + c.id)
    c.words = c.el.querySelector('.words, .player')
    c.side = c.el.dataset.side ?? 'top'
  }
  const see = chapters.find((c) => c.id === 'see')

  // ---- Where the page is -------------------------------------------------------------------------------------------
  let now = null, // the chapter that one reads
    rest = 0, // how close its middle is, 1 is there
    held = false,
    high = innerHeight
  /** The same lens as the stage has it: an upright window sees more from top to bottom. */
  const lens = (fov, a) => Math.tan(((fov * (a < 1 ? mix(1.42, 1, clamp((a - 0.45) / 0.55)) : 1)) / 2) * (Math.PI / 180))
  function measure() {
    if (tall !== upright.matches) aim()
    high = innerHeight
    const top = scrollY
    // The plus on the empty plot is always below the buttons, also on a low screen.
    const foot = $('.hero .acts').getBoundingClientRect().bottom + top + 14,
      plus = (9.19 / shots.top.far) * (1 / lens(shots.top.fov, innerWidth / high))
    shots.top.shift[1] = Math.max(-0.45, Math.min(tall ? -0.3 : -0.27, 1 - plus - (foot / high) * 2))
    for (const c of chapters) {
      const w = c.words.getBoundingClientRect()
      const middle = w.top + top + w.height / 2 - high * (c.side === 'top' ? (tall ? 0.27 : 0.285) : c.side === 'foot' ? (tall ? 0.72 : 0.8) : tall && c.side !== 'film' && c.side !== 'dark' ? 0.66 : 0.5)
      // Below the picture the end of the words is always above the buttons for sound and pause.
      const lowest = tall && (c.side === 'left' || c.side === 'right') ? w.bottom + top - high + 78 : 0
      c.middle = c.id === 'top' ? 0 : Math.max(0, middle, lowest)
      c.edge = (c.side === 'left' ? w.right : w.left) / document.documentElement.clientWidth
      // Where the words begin and end when one reads them, counted from the lower and from the upper edge.
      c.rise = 1 - (w.top + top - c.middle) / high
      c.foot = c.id === 'top' ? 0.8 : (w.bottom + top - c.middle) / high
      c.hold = c.id === 'top' ? high * 0.06 : c.id === 'faq' ? Math.max(high * 0.2, w.height / 2 - high * 0.3) : high * (c.id === 'home' ? 0.2 : 0.17)
    }
    const end = document.documentElement.scrollHeight - high,
      last = chapters.at(-1)
    last.middle = Math.min(last.middle, end)
    // A word in the sky is never wider than the window.
    const { far, fov } = shots.sky,
      a = innerWidth / high
    air.fit(Math.min(56, (far - 4) * 2 * lens(fov, a) * a * 0.86), tall ? 19 : 17.5, state.seconds)
    if (now && !held) state.veilGoal = shade(now)
  }
  // How dark it is behind the words: left, right, top, bottom, everywhere, and where the top and the bottom end.
  const veils = {
    top: () => [0, 0, 0.86, tall ? 0.62 : 0.5, 0, 0.42, tall ? 0.34 : 0.3, 0.5],
    left: (c) => (tall ? below(c) : [0.93, 0, 0.5, 0, 0, 0.6, 0.5, c.edge]),
    right: (c) => (tall ? below(c) : [0, 0.93, 0.5, 0, 0, 0.6, 0.5, c.edge]),
    film: () => [0, 0, 0.6, 0, 0, 0.6, 0.5, 0.5],
    dark: () => [0, 0, 0, 0, 0.74, 0.5, 0.5, 0.5],
    foot: () => [0, 0, 0.3, 0.82, 0, 0.14, tall ? 0.7 : 0.44, 0.5],
    bottom: () => [0, 0, 0.5, 0.72, 0, 0.76, tall ? 0.66 : 0.52, 0.5],
  }
  const below = (c) => [0, 0, 0.5, 0.96, 0, 0.6, Math.max(0.78, Math.min(1.12, c.rise + 0.2)), 0.5]
  const veil = (c) => (veils[c?.side] ?? veils.top)(c)
  /** The same while one scrolls. As soon as the words have left, nothing has to be dark. */
  function shade(c) {
    const off = (scrollY - c.middle) / high,
      k = 1 - smooth(0.5, 0.96, off < 0 ? -off / c.rise : off / c.foot)
    const v = veil(c)
    for (let i = 0; i < 5; i++) v[i] *= k
    // Words that go up over the picture take some of the dark with them.
    if (tall && v[3]) v[6] += clamp(off, 0, 0.4) * 0.7
    return v
  }
  const values = ['time', 'join', 'wires']
  /** The two chapters around this place, and how far the way from one to the other is done. */
  function between(y) {
    let i = chapters.length - 1
    while (i > 0 && y < chapters[i].middle - chapters[i].hold) i--
    const a = chapters[i],
      b = chapters[i + 1]
    const start = a.middle + a.hold
    if (!b || y <= start) return [a, a, 0]
    return [a, b, clamp((y - start) / Math.max(1, b.middle - b.hold - start))]
  }
  function shotOf(a, b, t) {
    if (a === b) return a.shot
    // The way into the monitor and out of it goes straight through the glass.
    const over = b.from ?? a.to
    if (!over) {
      const way = stage.blendShot(a.shot, b.shot, smooth(0, 1, t))
      return b.lift ? { ...way, pitch: way.pitch + Math.sin(t * Math.PI) * b.lift } : way
    }
    const half = b.from ? 0.6 : 0.4
    return t < half ? stage.blendShot(a.shot, over, smooth(0, 1, t / half)) : stage.blendShot(over, b.shot, smooth(0, 1, (t - half) / (1 - half)))
  }
  /** For the film the monitor is exactly where the player is. */
  const screen = $('#screen')
  function fit(shot) {
    const b = screen.getBoundingClientRect(),
      off = Math.abs(b.top + b.height / 2 - high / 2) / high,
      k = 1 - smooth(0.2, 0.62, off)
    root.classList.toggle('fits', k > 0.98 && !calm)
    if (k <= 0) return shot
    const { width, height } = stage.box
    const f = lens(desk.shot.fov, width / Math.max(1, height)),
      far = (desk.size[1] * height) / (2 * f * b.height)
    const exact = { ...desk.shot, far: desk.away + far, shift: [((b.left + b.width / 2) / width) * 2 - 1, 1 - ((b.top + b.height / 2) / height) * 2] }
    return stage.blendShot(shot, exact, k)
  }

  // ---- The project in the middle -----------------------------------------------------------------------------------
  const own = () => !!state.project?.own
  // On the way to a chapter further below nobody has to see the whole mess again.
  let hurry = 0
  /** How far everything has its place. Whoever has created a project comes from a village that is in order. */
  function orderOf(a, b, t) {
    const of = (c) => (c.order || (own() && (c.id === 'top' || performance.now() < hurry)) ? 1 : 0)
    return mix(of(a), of(b), t)
  }
  /** Without a project of their own the visitors get one as soon as everybody agrees. */
  function example(part) {
    const p = state.project
    if (!p && part > 0.6) {
      const seen = now.id === 'together' && !calm
      stage.build({ name: 'your-project', kind: 'globe', seconds: 5, quiet: true, now: !seen })
    } else if (p && !p.own && part < 0.3) {
      if (!calm) {
        stage.sparks.burst(site.x, 4, site.z, state.colors ?? ['#79e2c1', '#ffffff'], { count: 90, speed: 10, life: 1.1, glow: 0.2, size: 0.4 })
        for (let i = 0; i < 14; i++) stage.sparks.smoke(site.x + (Math.random() - 0.5) * 8, 1 + Math.random() * 5, site.z + (Math.random() - 0.5) * 7)
      }
      stage.clear()
    }
  }

  let seen = ''
  const wish = { time: 1, join: 0.5, wires: 0 }
  function follow() {
    const y = scrollY
    const [a, b, t] = between(y)
    const near = t > 0.5 ? b : a
    rest = near === a ? 1 - smooth(0, 0.5, t) : smooth(0.5, 1, t)
    if (near !== now) {
      leave(now)
      now = near
      root.dataset.side = near.side
      root.dataset.at = near.id
      enter(near)
    }
    if (held) return
    state.veilGoal = shade(near)
    let shot = shotOf(a, b, t)
    const inside = desk.near(shot)
    root.classList.toggle('indoors', inside)
    if (inside) shot = fit(shot)
    else root.classList.remove('fits')
    if (calm) {
      if (near.id + see.view !== seen) stage.look(near.shot, { cut: true })
      seen = near.id + see.view
    } else stage.look(shot, { speed: near.id === 'film' || inside ? 9 : a === b && now === see ? 3 : 5 })
    const s = smooth(0, 1, t)
    for (const v of values) wish[v] = mix(a[v], b[v], s)
    const part = calm ? orderOf(near, near, 0) : orderOf(a, b, t)
    stage.order(part)
    example(part)
    state.timeGoal = wish.time
    state.timeSpeed = 3
    state.gather = near.gather && rest > 0.1 ? near.at : null
  }

  // ---- What happens in a chapter -----------------------------------------------------------------------------------
  const asks = [
    { ask: 'Where do tests go?', right: 'Next to the code.', wrong: ['In /tests.', 'Next to the code.', 'In /spec, obviously.', 'We have tests?', 'In a folder called later.', 'Ask the toaster.'] },
    { ask: 'npm or pnpm?', right: 'pnpm. Always pnpm.', wrong: ['npm.', 'pnpm!', 'yarn. It is 2016, right?', 'Yes.', 'I vendored everything.', 'What is a package?'] },
    { ask: 'When do we release?', right: 'On Tuesday.', wrong: ['On Thursday.', 'Tuesday.', 'Friday, 16:55.', 'I already did.', 'When it stops smoking.', 'Nobody told me.'] },
    { ask: 'What are we building?', right: 'Yours. The one in the middle.', wrong: ['A shop.', 'A ship.', 'A sheep?', 'I only do walls.', 'It was a cellar this morning.', 'That is above my context.'] },
  ]
  let round = 0,
    next = 0,
    queue = []
  const later = (s, fn) => queue.push({ at: state.seconds + s, fn })
  const mixed = (list) => [...list].sort(() => Math.random() - 0.5)
  /** Everybody who holds up a sign, in any order. */
  const bearers = () => mixed(army.squads.filter((s) => !s.islet)).map((s) => s.bearer)
  /**
   * Those who may say something. In a narrow window only few signs are in the picture, so there it is everybody one
   * sees. Whoever is part of a letter in the sky is quiet.
   */
  const visible = (b) => {
    const p = stage.where(stage.head(b))
    return p && Math.abs(p[0] / innerWidth - 0.5) < 0.6 && Math.abs(p[1] / innerHeight - 0.5) < 0.6
  }
  const voices = () => (tall ? mixed(army.list.filter((b) => b.shown && !b.squad.islet && !b.fly && !b.air && visible(b))) : bearers())
  const above = (b) => () => stage.head(b, 1)
  /** The same question before and after. First everybody has another answer. */
  function question(good) {
    const q = asks[round++ % asks.length]
    talk.drop('ask')
    later(0.15, () => talk.label('ask', () => [flag.x, flag.y + 4.1, flag.z], q.ask, { cls: 'ask', shy: tall }))
    // Each answer comes from another harness.
    const most = phone ? 4 : 8,
      heard = new Set()
    voices().forEach((b, i) =>
      later(0.8 + (i % 26) * 0.07, () => {
        const n = heard.size
        if (n >= most || heard.has(b.sign) || !talk.say(above(b), good ? q.right : q.wrong[n % q.wrong.length], { sign: b.sign, ms: 3700, cls: good ? 'good' : '', close: tall })) return
        b.hop = 1
        heard.add(b.sign)
      }),
    )
    next = state.seconds + 6
  }
  function enter(c) {
    queue = []
    next = state.seconds + 0.6
    if (c.id === 'team') meet.call()
    else meet.leave()
    // The army makes room, so that one sees the team from over the lake.
    army.clear = c.id === 'team' ? [site.x - 9, site.x + 9, site.z + 7, site.z + 21] : null
    if (c.id === 'team') {
      if (stage.state.running) setTimeout(() => now === c && choose(picked ?? 0), 500)
      else choose(picked ?? 0)
    }
    if (c.id === 'grow') later(1.4, () => told || chorus('Never deploy on Fridays.', phone ? 3 : 6))
    if (c.id === 'sky') {
      turn = 0
      fly(typed ?? sayings()[0])
    } else air.write('', state.seconds)
    if (c === see && !own() && state.project?.name !== 'your-project') example(1)
  }
  function leave(c) {
    talk.drop('ask')
    talk.drop('spot')
    talk.hush()
    if (c?.id === 'team') {
      meet.chosen = null
      focus = null
    }
  }
  /** Many voices, one sentence. */
  function chorus(text, most = phone ? 4 : 9) {
    talk.hush()
    const heard = new Set(),
      everybody = now?.id === 'team' ? [...mixed(meet.here), ...voices()] : voices()
    everybody.forEach((b, i) =>
      later(0.1 + (i % 30) * 0.06, () => {
        if (heard.size >= most || heard.has(b.sign) || !talk.say(above(b), text, { sign: b.sign, cls: 'good', ms: 3600, close: tall })) return
        b.hop = 1.2
        heard.add(b.sign)
      }),
    )
    army.cheer(flag.x, flag.z, state.seconds)
  }
  let told = null
  /** The visitor says what always counts. The tree of the project grows by it. */
  function tell(text) {
    told = text
    Fl.places.grown = Math.min(1, Fl.places.grown + 0.24)
    stage.sparks.burst(skills.x, 8, skills.z, ['#dcff8c', '#79e2c1', '#ffffff', '#ffd45c'], { count: 60, speed: 8, up: 3, life: 1.4, glow: 0.6, size: 0.2 })
    chorus(text)
    later(4.4, () => {
      if (now.id !== 'grow') return
      for (const b of bearers()) if (talk.say(above(b), 'I wrote it on my hat.', { sign: b.sign, ms: 2600 })) return
    })
  }

  // ---- A word in the sky -------------------------------------------------------------------------------------------
  let typed = null,
    turn = 0,
    change = 0
  /** What they write as long as nobody has said anything. */
  const sayings = () => [...(own() && state.project.name.length < 15 ? [state.project.name] : []), 'YOU', 'LEAD', 'THEY', 'BUILD']
  function fly(text) {
    air.write(text, state.seconds)
    change = state.seconds + 6.4
  }
  // Everybody who stays on the ground has an opinion.
  const cries = [
    'Left! No, the other left.', 'Who holds the sign? Me. Always me.', 'I can read it from here!', 'Is this in the docs?', 'Do not look down!', 'I would join, but heights…',
    'One of them is asleep.', 'I wanted to be the dot.', 'No meeting. They just went.', 'Can somebody merge the O?', 'It compiles! It even flies.',
  ]
  let cried = 0
  function cry() {
    next = state.seconds + 2.3
    const text = cries[cried % cries.length]
    for (const b of voices()) {
      // Not right beside the flag, where the name of the visitor is.
      if (Math.abs(b.x - flag.x) > (tall ? 2 : 8) && talk.say(above(b), text, { sign: b.sign, ms: 3200 })) return cried++
    }
  }
  /** The word of the visitor. Without one they go on with their own. */
  function write(text) {
    typed = text || null
    fly(typed ?? sayings()[turn % sayings().length])
    return air.up.length
  }

  // ---- One place ---------------------------------------------------------------------------------------------------
  const spots = { tasks: [tasks.x + 1, tasks.z + 7], running: [running.x - 3, running.z + 6.6], memory: [memory.x - 2, memory.z - 6], skills: [skills.x + 5, skills.z + 7] }
  /** The small window shows another part of the project, and the camera goes there. */
  function look(id) {
    see.view = see.tab = id
    see.shot = shots[id]
    see.at = spots[id]
  }
  look('tasks')
  /** For a few seconds the camera shows what is happening, and then it goes back to its place. */
  let peeks = 0
  function peek(seconds) {
    const mine = ++peeks
    see.shot = shots.wide
    see.view = 'wide' + mine
    setTimeout(() => mine === peeks && see.shot === shots.wide && look(see.tab), seconds * 1000)
  }

  // ---- The team ----------------------------------------------------------------------------------------------------
  const lines = [
    'I plan first. Then I plan the plan.',
    'Hand me a task. I bring bricks.',
    'It works. Now it should also be pretty.',
    'I found 3 things. One is your typo.',
    'I will try to break it. Nothing personal.',
    'Nobody commits a secret on my watch.',
    'I write it down, so you never explain it twice.',
    'I read all the docs. Even the boring ones.',
  ]
  const spot = Fl.math.light('#fff0d0', 1.5),
    shine = Fl.math.light('#d1fe69', 0.9)
  let picked = null,
    focus = null
  function choose(k) {
    picked = k
    const b = meet.who(k)
    if (!b) return
    meet.chosen = b
    focus = k
    talk.hush()
    later(stage.state.running ? 0.55 : 0, () => talk.say(() => stage.head(b), lines[k], { sign: [0, 1, 2, 4, 1, 8, 0, 6][k], ms: 5200, force: !tall || see.rise < 0.6 }))
  }

  // ---- Every picture -----------------------------------------------------------------------------------------------
  stage.on('frame', ({ dt }) => {
    follow()
    if (!held) for (const v of ['join', 'wires']) state[v] = ease(state[v], wish[v], 4, dt)
    state.good = 1
    // Closer to the one who is speaking.
    if (focus != null && !held && now?.id === 'team') {
      const s = meet.seat(focus),
        g = stage.camera.goal
      stage.camera.goal = { ...g, at: [mix(g.at[0], s.x, rest), g.at[1], mix(g.at[2], s.z, rest)] }
    }
    const open = desk.near(stage.camera.now)
    desk.batch.shown = open
    // The letters shine on the roofs.
    const glow = air.part * (1 - state.dim)
    extra.points = open ? desk.points : glow > 0.05 ? [{ at: [air.sky.at[0], 17, air.sky.at[2]], reach: 38, color: shine.map((v) => v * glow) }] : focus != null && meet.seat(focus) ? [{ at: [meet.seat(focus).x - 1.2, 2.8, meet.seat(focus).z + 3], reach: 7, color: spot }] : null
    extra.clouds = open ? 0 : 1
    for (let i = queue.length - 1; i >= 0; i--)
      if (state.seconds >= queue[i].at) {
        const [q] = queue.splice(i, 1)
        q.fn()
      }
    if (now?.id === 'sky') {
      if (!typed && !calm && state.seconds > change) fly(sayings()[++turn % sayings().length])
      if (rest > 0.6 && state.seconds > next) cry()
    }
    if (!held && rest > 0.55 && state.seconds > next && (now?.id === 'apart' ? wave.far < 20 : now?.id === 'together' && wave.far > 72)) question(now.id === 'together')
  })
  measure()
  return {
    measure,
    follow,
    chorus,
    tell,
    choose,
    write,
    see: look,
    peek,
    meet,
    desk,
    shots,
    chapters,
    /** Another time of day for the chapter with the small window, or its own one again. */
    hour: (time) => (see.time = time ?? 1.3),
    /** For a moment the way to another chapter leads past the mess, not through it. */
    pass: (ms) => (hurry = performance.now() + ms),
    /** The village belongs to the building site for a while, and scrolling does not move the camera. */
    set held(v) {
      held = v
      seen = ''
      if (v) root.classList.remove('indoors', 'fits')
      // Then there are no words, and the sky is as bright as it is.
      state.veilGoal = veil(v ? { side: 'film' } : now)
    },
    get held() {
      return held
    },
    get now() {
      return now
    },
    get rest() {
      return rest
    },
    /** The words are below the picture and not beside it. */
    get tall() {
      return tall
    },
  }
}
