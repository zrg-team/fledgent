/**
 * The flight through the village while one scrolls. Each chapter has its place, its time of day and its scene. In
 * the middle of a chapter the camera rests, and between two chapters it flies.
 */
Fl.story = (stage, { phone, calm }) => {
  const { clamp, smooth, mix, ease } = Fl.math
  const { talk, harness, site, state, extra } = stage
  const $ = (s) => document.querySelector(s)
  const root = document.documentElement
  const S = Fl.signs.all
  const meet = Fl.meet({ ...stage, calm })
  const desk = Fl.desk(stage.R.kit)
  extra.batches = [desk.batch]

  // Words are at the side, so the picture moves to the other one. On a phone they are below it.
  const beside = (x, y = -0.02) => (phone ? [0, 0.42] : [x, y])
  const big = (n, small) => (phone ? small : n)
  const shots = {
    top: { at: [4, 1, -2], yaw: -0.42, pitch: 0.34, far: big(96, 104), fov: 30, shift: phone ? [0, -0.26] : [0, -0.2], blur: 2.4 },
    apart: { at: [2, 3, -16], yaw: -0.3, pitch: 0.36, far: big(156, 178), shift: beside(0.34), blur: 1.4 },
    together: { at: [-3, 2, -18], yaw: -0.2, pitch: 0.42, far: big(136, 150), shift: beside(-0.4), blur: 1.6 },
    once: { at: [site.x, 2.6, site.z + 7], yaw: -0.3, pitch: 0.27, far: big(28, 30), fov: 30, shift: beside(0.42, -0.2), blur: 4.6 },
    // Right above the water: everybody else walks behind the camera.
    team: { at: [meet.seat(0).x, 1.25, meet.seat(0).z], yaw: -0.12, pitch: 0.07, far: big(8.8, 9.4), fov: 30, shift: beside(-0.42, -0.2), blur: 5 },
    look: { at: [site.x, 5.2, site.z], yaw: 0.34, pitch: 0.26, far: big(46, 56), fov: 30, shift: beside(0.34, -0.06), blur: 4.4 },
    door: { ...desk.shot, far: 100 },
    home: { ...desk.shot, far: big(249, 262), shift: [0, phone ? -0.08 : -0.31] },
    sun: { at: [0, 0, -2], yaw: 0, pitch: 1.32, far: big(228, 254), fov: 30, shift: [0, phone ? 0.47 : 0.4], blur: 0.6 },
  }
  // One line per chapter: the section, its picture, the time of day, and what is to be seen. With `lift` the camera
  // comes over the roofs.
  const chapters = [
    { id: 'top', shot: shots.top, time: 0, join: 0.72, wires: 0 },
    { id: 'apart', shot: shots.apart, time: 0.55, join: 0, wires: 1, good: 0 },
    { id: 'together', shot: shots.together, time: 1, join: 1, wires: 1, good: 1 },
    { id: 'once', shot: shots.once, time: 1.35, join: 1, wires: 0, good: 1 },
    { id: 'team', shot: shots.team, lift: 0.34, time: 1.8, join: 1, wires: 0 },
    { id: 'look', shot: shots.look, lift: 0.2, time: 2.3, join: 1, wires: 0 },
    { id: 'home', shot: shots.home, from: shots.door, time: 3.7, join: 1, wires: 0 },
    { id: 'film', shot: shots.home, time: 4, join: 1, wires: 0 },
    { id: 'faq', shot: shots.home, to: shots.door, time: 4.1, join: 1, wires: 0 },
    { id: 'get', shot: shots.sun, time: 5, join: 0.9, wires: 0 },
  ]
  for (const c of chapters) {
    c.el = $('#' + c.id)
    c.words = c.el.querySelector('.words, .player')
    c.side = c.el.dataset.side ?? 'top'
  }

  // ---- Where the page is -------------------------------------------------------------------------------------------
  let now = null, // the chapter that one reads
    rest = 0, // how close its middle is, 1 is there
    held = false,
    high = innerHeight
  function measure() {
    high = innerHeight
    const top = scrollY
    for (const c of chapters) {
      const w = c.words.getBoundingClientRect()
      const middle = w.top + top + w.height / 2 - high * (c.side === 'top' ? (phone ? 0.27 : 0.285) : phone && c.side !== 'film' && c.side !== 'dark' ? 0.66 : 0.5)
      // On a phone the end of the words is always above the buttons for sound and pause.
      const lowest = phone && (c.side === 'left' || c.side === 'right') ? w.bottom + top - high + 78 : 0
      c.middle = c.id === 'top' ? 0 : Math.max(0, middle, lowest)
      c.edge = (c.side === 'left' ? w.right : w.left) / document.documentElement.clientWidth
      c.hold = c.id === 'top' ? high * 0.06 : c.id === 'faq' ? Math.max(high * 0.2, w.height / 2 - high * 0.3) : high * (c.id === 'home' ? 0.2 : 0.17)
    }
    const end = document.documentElement.scrollHeight - high,
      last = chapters.at(-1)
    last.middle = Math.min(last.middle, end)
    if (now && !held) state.veilGoal = veil(now)
  }
  // How dark it is behind the words: left, right, top, bottom, everywhere, and where the top and the bottom end.
  const veils = {
    top: [0, 0, 0.86, phone ? 0.5 : 0, 0, 0.42, 0.34],
    left: phone ? [0, 0, 0.5, 0.96, 0, 0.6, 0.78] : [0.93, 0, 0.5, 0, 0, 0.6, 0.5],
    right: phone ? [0, 0, 0.5, 0.96, 0, 0.6, 0.78] : [0, 0.93, 0.5, 0, 0, 0.6, 0.5],
    film: [0, 0, 0.6, 0, 0, 0.6, 0.5],
    dark: [0, 0, 0, 0, 0.74, 0.5, 0.5],
    bottom: [0, 0, 0.5, 0.72, 0, 0.76, phone ? 0.66 : 0.52],
  }
  const veil = (c) => [...(veils[c?.side] ?? veils.top), c?.side === 'left' || c?.side === 'right' ? c.edge : 0.5]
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
    const a = width / Math.max(1, height),
      wide = a < 1 ? mix(1.42, 1, clamp((a - 0.45) / 0.55)) : 1,
      f = Math.tan(((desk.shot.fov * wide) / 2) * (Math.PI / 180)),
      far = (desk.size[1] * height) / (2 * f * b.height)
    const exact = { ...desk.shot, far: desk.away + far, shift: [((b.left + b.width / 2) / width) * 2 - 1, 1 - ((b.top + b.height / 2) / height) * 2] }
    return stage.blendShot(shot, exact, k)
  }

  let seen = ''
  function follow() {
    const y = scrollY
    const [a, b, t] = between(y)
    const near = t > 0.5 ? b : a
    rest = near === a ? 1 - smooth(0, 0.5, t) : smooth(0.5, 1, t)
    if (near !== now) {
      leave(now)
      now = near
      root.dataset.side = near.side
      state.veilGoal = veil(near)
      root.dataset.at = near.id
      enter(near)
    }
    if (held) return
    let shot = shotOf(a, b, t)
    if (desk.near(shot)) shot = fit(shot)
    else root.classList.remove('fits')
    const same = calm ? near.id : ''
    if (calm) {
      if (same !== seen) stage.look(near.shot, { cut: true })
      seen = same
    } else stage.look(shot, { speed: near.id === 'film' || desk.near(shot) ? 9 : 5 })
    const s = smooth(0, 1, t)
    for (const v of values) wish[v] = mix(a[v], b[v], s)
    wish.good = near.good ?? 1
    state.timeGoal = wish.time
    state.timeSpeed = 3
  }
  const wish = { time: 0, join: 0.72, wires: 0, good: 1 }

  // ---- What happens in a chapter -----------------------------------------------------------------------------------
  const asks = [
    { ask: 'Where do tests go?', right: 'Next to the code.', wrong: ['In /tests.', 'Next to the code.', 'In /spec, obviously.', 'We have tests?', 'In a folder called later.', 'Ask the toaster.'] },
    { ask: 'npm or pnpm?', right: 'pnpm. Always pnpm.', wrong: ['npm.', 'pnpm!', 'yarn. It is 2016, right?', 'Yes.', 'I vendored everything.', 'What is a package?'] },
    { ask: 'When do we release?', right: 'On Tuesday.', wrong: ['On Thursday.', 'Tuesday.', 'Friday, 16:55.', 'I already did.', 'When it stops smoking.', 'Nobody told me.'] },
    { ask: 'What did we learn last week?', right: 'Never touch the cache first.', wrong: ['I was not there.', 'It was the cache.', 'It is always DNS.', 'New session, who dis?', 'I kept that to myself.', 'Something with a horse.'] },
  ]
  let round = 0,
    next = 0,
    queue = [],
    told = null
  const later = (s, fn) => queue.push({ at: state.seconds + s, fn })
  const over = (p) => () => [p.now[0], p.now[1] + 7.4, p.now[2]]
  function question(good) {
    const q = asks[round % asks.length],
      places = [...harness.islets].sort(() => Math.random() - 0.5)
    if (now.id === 'apart' || now.id === 'together') talk.drop('ask')
    later(0.15, () => talk.label('ask', [site.x, (state.project?.work.high ?? 8) + 3.4, site.z], told && good ? 'What always counts?' : q.ask, { cls: 'ask' }))
    let n = 0
    const answer = () => (good ? (told ?? q.right) : q.wrong[n % q.wrong.length]),
      cls = good ? 'good' : ''
    places.forEach((p, i) =>
      later(0.7 + i * 0.16, () => {
        if (n < (phone ? 4 : 9) && talk.say(over(p), answer(), { sign: p.sign, ms: 3900 - i * 60, cls })) n++
      }),
    )
    // The ones in the village have an opinion, too.
    later(1.6, () => {
      const most = n + (phone ? 3 : good ? 5 : 2)
      for (const b of [...stage.crowd.bits].sort(() => Math.random() - 0.5)) {
        if (n >= most) break
        if (!talk.say(() => stage.head(b), answer(), { sign: (n * 5 + round) % S.length, ms: 2600, cls })) continue
        b.hop = 1
        n++
      }
    })
    round++
    next = state.seconds + 6
  }
  function enter(c) {
    queue = []
    next = 0
    if (['home', 'film', 'faq'].includes(c.id) && !state.project) stage.build({ name: 'your-project', kind: 'globe', now: true })
    if (c.id === 'apart' && !state.project && !calm) stage.build({ name: 'your-project', kind: 'globe', seconds: 6.5, quiet: true })
    if ((c.id === 'apart' || c.id === 'together' || c.id === 'once' || c.id === 'team' || c.id === 'look') && !state.project) stage.build({ name: 'your-project', kind: 'globe', now: true })
    if (c.id === 'once' || c.id === 'team') meet.call()
    else meet.leave()
    if (c.id === 'team') setTimeout(() => now === c && choose(picked ?? 0), calm ? 0 : 500)
    if (c.id === 'once') later(1.4, () => told || chorus('Never deploy on Fridays.', 5))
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
    const bits = [...meet.here].sort(() => Math.random() - 0.5)
    let n = 0
    bits.forEach((b, i) =>
      later(0.1 + i * 0.09, () => {
        if (n >= most) return
        const sign = n % S.length
        if (!talk.say(() => stage.head(b), text, { sign, cls: 'good', ms: 3600 })) return
        b.hop = 1
        n++
      }),
    )
  }
  function tell(text) {
    told = text
    meet.happy(2.2)
    chorus(text)
    later(4.4, () => {
      const b = meet.here[Math.floor(Math.random() * meet.here.length)]
      if (b && now.id === 'once') talk.say(() => stage.head(b), 'I wrote it on my hat.', { sign: 5, ms: 2600 })
    })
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
  const spot = Fl.math.light('#fff0d0', 1.5)
  let picked = null,
    focus = null
  function choose(k) {
    picked = k
    const b = meet.who(k)
    if (!b) return
    meet.chosen = b
    focus = k
    talk.hush()
    later(calm ? 0 : 0.55, () => talk.say(() => stage.head(b), lines[k], { sign: [0, 1, 2, 4, 1, 8, 0, 6][k], ms: 5200, force: true }))
  }

  // ---- Every picture -----------------------------------------------------------------------------------------------
  stage.on('frame', ({ dt }) => {
    follow()
    if (!held) for (const v of ['join', 'wires']) state[v] = ease(state[v], wish[v], 4, dt)
    state.good = wish.good
    // Closer to the one who is speaking.
    if (focus != null && !held && now?.id === 'team') {
      const s = meet.seat(focus),
        g = stage.camera.goal
      stage.camera.goal = { ...g, at: [mix(g.at[0], s.x, rest), g.at[1], mix(g.at[2], s.z, rest)] }
    }
    const open = desk.near(stage.camera.now)
    desk.batch.shown = open
    extra.points = open ? desk.points : focus != null && meet.seat(focus) ? [{ at: [meet.seat(focus).x - 1.2, 2.8, meet.seat(focus).z + 3], reach: 7, color: spot }] : null
    extra.clouds = open ? 0 : 1
    for (let i = queue.length - 1; i >= 0; i--)
      if (state.seconds >= queue[i].at) {
        const [q] = queue.splice(i, 1)
        q.fn()
      }
    if (!held && rest > 0.55 && (now?.id === 'apart' || now?.id === 'together') && state.seconds > next && state.project?.done) question(now.id === 'together')
  })
  measure()
  return {
    measure,
    follow,
    chorus,
    tell,
    choose,
    meet,
    desk,
    shots,
    chapters,
    /** The village belongs to the building site for a while, and scrolling does not move the camera. */
    set held(v) {
      held = v
      seen = ''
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
  }
}
