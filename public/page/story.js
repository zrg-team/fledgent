/**
 * The way through the star system while one scrolls. Each planet is a chapter with its problems. Then the project comes
 * to the middle, and from there order reaches all of them, as far as one has scrolled, and back again. In the middle of a
 * chapter the camera rests.
 */
Fl.story = (stage, { phone, calm }) => {
  const { clamp, smooth, mix, add } = Fl.math
  const { talk, state, extra, planets, center } = stage
  const $ = (s) => document.querySelector(s)
  const root = document.documentElement
  const desk = Fl.desk(stage.R.kit)

  // Words are at the side, so the picture moves to the other one. In a window that is higher than it is wide, like on a
  // phone, they are below it.
  let tall = upright.matches
  const shots = {}
  /**
   * From where one looks at each planet, with the sun behind it: `sun` is how far beside the planet it is, in degrees to
   * the right. `side` is where the planet is in the picture.
   */
  const views = [
    { id: 'sync', sun: 11, pitch: 0.22, side: 1 },
    { id: 'memory', sun: -11, pitch: 0.22, side: -1 },
    { id: 'tasks', sun: 12, pitch: 0.2, side: 1 },
    { id: 'running', sun: -12, pitch: 0.17, side: -1, up: 1 },
    { id: 'credits', sun: 12, pitch: 0.18, side: 1, up: 1.4 },
    { id: 'grow', sun: -14, pitch: 0.17, side: -1, up: 0.6 },
    { id: 'skills', sun: 27, pitch: 0.34, side: 1, up: 1 },
    { id: 'nest', sun: -20, pitch: 0.19, side: -1, up: 0.8 },
  ]
  /** From which side one has to look at a planet so that the sun is there in the picture, seen from so far away. */
  function asideOf({ id, sun }, far) {
    const o = Fl.orbits[id],
      d = far * o.size,
      want = Math.sin((sun * Math.PI) / 180)
    let a = 0
    for (let i = 0; i < 12; i++) a = Math.asin(clamp((want * Math.sqrt(o.far ** 2 + d * d + 2 * o.far * d * Math.cos(a))) / o.far, -1, 1))
    return a
  }
  /** How much the row of planets takes at the lower edge, measured also while nobody sees it. */
  const row = $('#hud')
  let low = 141
  function floor() {
    const { hidden, className } = row
    row.hidden = false
    row.className = 'hud'
    // Beside a card on a phone it has no place at all.
    if (row.offsetHeight) low = innerHeight - row.offsetTop
    row.hidden = hidden
    row.className = className
  }
  /** The same lens as the stage has it: an upright window sees more from top to bottom. */
  const wider = (a) => (a < 1 ? mix(1.42, 1, clamp((a - 0.45) / 0.55)) : 1),
    lens = (fov, a) => Math.tan(((fov * wider(a)) / 2) * (Math.PI / 180))
  function aim() {
    tall = upright.matches
    floor()
    // The less wide a window is, the further away everything has to be to fit beside the words.
    const beside = (x, y = -0.02) => (tall ? [0, 0.4] : [x, y]),
      a = innerWidth / innerHeight,
      room = Math.min(1.5, Math.max(1, 1.58 / a)),
      big = (n, small) => (tall ? small : n * room),
      /** From how far away this much fits into the width of an upright window. */
      fits = (wide) => wide / (2 * a * lens(30, a)),
      // The planets are not the same way out on both sides.
      mid = [0, 0, 0],
      // What is free beside the first words, or below them in an upright window, belongs to the system. A picture of it is
      // already there, so the camera has to show the same: index.html says where the sun is. That counts in the picture,
      // not in the window: a scroll bar makes it less wide, and without the bars of the browser it is higher on a phone.
      // From where one looks is the same as in scripts/pages-stills.mjs, and only the lens goes with the window.
      sun = firstSun(),
      pane = { w: $('#sky').offsetWidth || innerWidth, h: $('#sky').offsetHeight || innerHeight },
      first = tall ? { pitch: 0.55, far: 476 } : { pitch: 0.33, far: 345 },
      // Keep the monitor below the summary even when the three points stack on a phone.
      text = $('#see .words').offsetHeight / innerHeight,
      end = Math.max((tall ? 0.27 : 0.285) + text / 2, (innerHeight < 561 ? 58 : innerHeight < 720 ? 74 : 92) / innerHeight + text),
      roomView = desk.away * big(2.06, 2.2),
      frame = desk.top / (lens(30, a) * (roomView - desk.away)),
      lift = Math.min(tall ? -0.1 : -0.36, 0.92 - 2 * end - frame),
      // Without words the whole system stands between the head of the page and the row of planets, with all its names.
      head = innerHeight < 561 ? 56 : 74,
      free = innerHeight - head - low - 54,
      whole = Math.max(big(470), (190 * innerHeight) / (2 * lens(30, a) * free)),
      unit = innerHeight / (2 * lens(30, a) * whole),
      middle = head + free / 2 - 4.5 * unit
    const all = {
      top: {
        ...first, at: mid, yaw: 0, blur: 0, shift: [(2 * sun.x) / pane.w - 1, 1 - (2 * sun.y) / pane.h],
        fov: (Math.atan(pane.h / (2 * first.far * sun.unit)) * 360) / Math.PI / wider(pane.w / pane.h),
      },
      /** The same without words: the whole system, above the row of planets at the lower edge. */
      wide: tall ? { at: mid, yaw: 0, pitch: 0.66, far: fits(300), shift: [0, 0.14] } : { at: mid, yaw: 0, pitch: 0.42, far: whole, shift: [0, 1 - (2 * middle) / innerHeight] },
      // The words are never on the name of Fledgent: on a phone that is higher, and on its side further to the right.
      center: { at: [0, 15, 0], yaw: -0.62, pitch: 0.38, far: big(innerHeight < 561 ? 280 : 268, fits(innerWidth < 560 ? 124 : 112)), shift: [0, -0.04], clear: true },
      door: { ...desk.shot, far: desk.away * 0.84 },
      home: { ...desk.shot, far: roomView, shift: [0, lift] },
      get: { at: [0, 4, 0], yaw: tall ? 0 : 0.16, pitch: tall ? 0.56 : 0.34, far: big(430, fits(230)), shift: [0, tall ? 0.36 : 0.4] },
    }
    views.forEach((v, i) => {
      const far = big(80, 80)
      v.aside = asideOf(v, far)
      all[v.id] = { on: i, at: [0, 7.4 + (v.up ?? 0), 0], aside: v.aside, pitch: v.pitch, far, shift: beside(0.33 * v.side, 0.06), blur: 0.9 }
    })
    // The chapters keep the same pictures when the window gets another shape.
    for (const k of Object.keys(all)) shots[k] = Object.assign(shots[k] ?? {}, all[k])
  }
  aim()
  // One line for each chapter: the section, its picture, and how far everything has its place.
  const chapters = [
    { id: 'top', shot: shots.top, order: 0 },
    ...views.map((v, i) => ({ id: v.id, shot: shots[v.id], planet: i, order: 0 })),
    { id: 'center', shot: shots.center, order: 1 },
    { id: 'see', shot: shots.home, from: shots.door, order: 1 },
    { id: 'film', shot: shots.home, order: 1 },
    { id: 'faq', shot: shots.home, to: shots.door, order: 1 },
    { id: 'get', shot: shots.get, order: 1 },
  ]
  for (const c of chapters) {
    c.el = $('#' + c.id)
    c.words = c.el.querySelector('.words, .player')
    c.side = c.el.dataset.side ?? 'top'
    c.rows = Fl.planets.list[c.planet]?.rows
  }
  // The old desk and the project summary now share a stop.
  const named = (id) => chapters.find((c) => c.id === (id === 'home' ? 'see' : id))

  // ---- Where the page is ----------------------------------------------------------------------------------------------
  let now = null, // the chapter that one reads
    rest = 0, // how close its middle is, 1 is there
    held = false,
    high = innerHeight,
    y = scrollY
  // Whoever asks for it in the middle of a picture makes the browser lay out everything once more.
  addEventListener('scroll', () => (y = scrollY), { passive: true })
  function measure() {
    // A reduced-motion view also needs a fresh shot after a resize within the same chapter.
    seen = ''
    aim()
    high = innerHeight
    const top = (y = scrollY)
    for (const c of chapters) {
      const w = c.words.getBoundingClientRect()
      const middle = w.top + top + w.height / 2 - high * (c.side === 'top' ? (tall ? 0.27 : 0.285) : c.side === 'foot' ? 0.8 : tall && c.side !== 'film' && c.side !== 'dark' ? 0.66 : 0.52)
      // Below the picture the end of the words is always above the buttons at the lower edge.
      const lowest = tall && (c.side === 'left' || c.side === 'right') ? w.bottom + top - high + 84 : 0
      c.middle = c.id === 'top' ? 0 : Math.max(0, middle, lowest)
      // Whoever comes by a link begins with the first word, also where not all of them fit.
      c.start = Math.max(0, Math.min(c.middle, w.top + top - (high < 561 ? 58 : high < 720 ? 74 : 92)))
      c.headroom = w.top + top - c.start
      c.edge = (c.side === 'left' ? w.right : w.left) / root.clientWidth
      // Fit the winged logo into the space left by the project, including on short phones.
      if (c.id === 'center') {
        if (tall) {
          const room = Math.max(64, c.headroom - 70)
          c.shot.far = Math.max(c.shot.far, (21 * high) / (room * lens(30, innerWidth / high)))
          c.shot.shift[1] = 1 - (2 * (56 + room * 0.78)) / high
        } else {
          c.shot.shift[0] = c.edge - 0.025
          c.shot.far = Math.max(c.shot.far, (142 * high) / Math.max(1, innerWidth - w.right))
        }
      }
      // Where the words begin and end when one reads them, counted from the lower and from the upper edge.
      c.rise = 1 - (w.top + top - c.middle) / high
      c.foot = c.id === 'top' ? 0.8 : (w.bottom + top - c.middle) / high
      c.hold = c.id === 'top' ? high * 0.06 : c.id === 'faq' ? Math.max(high * 0.2, w.height / 2 - high * 0.3) : high * (c.id === 'see' ? 0.2 : 0.17)
    }
    const end = root.scrollHeight - high,
      last = chapters.at(-1)
    last.start = last.middle = end
    // Native scroll snaps rest at the same place as a link, even when the words sit below the planet.
    for (const c of chapters) {
      if (c.id !== 'top' && c.side !== 'dark' && c.side !== 'bottom') c.words.style.scrollMarginTop = c.headroom + 'px'
    }
    if (now && !held) state.veilGoal = shade(now)
  }
  // How dark it is behind the words: left, right, top, bottom, everywhere, and where the top and the bottom end.
  const veils = {
    top: () => (tall ? [0, 0, 0.66, 0.5, 0, 0.36, 0.4, 0.5] : [0.84, 0, 0.4, 0, 0, 0.7, 0.5, 0.4]),
    left: (c) => (tall ? below(c) : [0.9, 0, 0.4, 0, 0, 0.7, 0.5, c.edge]),
    right: (c) => (tall ? below(c) : [0, 0.9, 0.4, 0, 0, 0.7, 0.5, c.edge]),
    over: () => [0, 0, 0.96, 0, 0, tall ? 0.22 : 0.38, 0.5, 0.5],
    film: () => [0, 0, 0.5, 0, 0, 0.6, 0.5, 0.5],
    dark: () => [0, 0, 0, 0, 0.74, 0.5, 0.5, 0.5],
    bottom: () => [0, 0, 0.5, 0.8, 0, 0.76, tall ? 0.66 : 0.56, 0.5],
    none: () => [0, 0, 0.34, 0, 0, 0.7, 0.5, 0.5],
  }
  const below = (c) => [0, 0, 0.5, 0.96, 0, 0.66, Math.max(0.78, Math.min(1.12, c.rise + 0.2)), 0.5]
  const veil = (c) => (veils[c?.id === 'see' ? 'over' : c?.side] ?? veils.top)(c)
  /** The same while one scrolls. As soon as the words have left, nothing has to be dark. */
  function shade(c) {
    const off = (y - c.middle) / high,
      k = 1 - smooth(0.5, 0.96, off < 0 ? -off / c.rise : off / c.foot)
    const v = veil(c)
    for (let i = 0; i < 5; i++) v[i] *= k
    // Words that go up over the picture take some of the dark with them.
    if (tall && v[3]) v[6] += clamp(off, 0, 0.4) * 0.7
    return v
  }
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
    if (a === b) return a.close ?? a.shot
    // The way into the monitor and out of it goes straight through the glass.
    const over = b.from ?? a.to
    if (!over) return stage.blendShot(a.shot, b.shot, smooth(0, 1, t), 1)
    const half = b.from ? 0.55 : 0.45
    return t < half ? stage.blendShot(a.shot, over, smooth(0, 1, t / half)) : stage.blendShot(over, b.shot, smooth(0, 1, (t - half) / (1 - half)))
  }
  /** For the film the monitor is exactly where the player is. */
  const screen = $('#screen')
  function fit(shot) {
    const b = screen.getBoundingClientRect(),
      off = Math.abs(b.top + b.height / 2 - high / 2) / high,
      k = 1 - smooth(0.2, 0.62, off)
    root.classList.toggle('fits', k > 0.98 && (!calm || now?.id === 'film'))
    if (k <= 0) return shot
    const { width, height } = stage.box
    const f = lens(desk.shot.fov, width / Math.max(1, height)),
      far = (desk.size[1] * height) / (2 * f * b.height)
    const exact = { ...desk.shot, far: desk.away + far, shift: [((b.left + b.width / 2) / width) * 2 - 1, 1 - ((b.top + b.height / 2) / height) * 2] }
    return stage.blendShot(shot, exact, k)
  }

  // ---- Order follows the page -------------------------------------------------------------------------------------------
  const own = () => !!stage.project?.now?.own
  /** Without a project of their own the visitors see what would happen with one. */
  function example(part) {
    const c = center.state
    if (own()) void 0
    else if (part > 0.1 && !c.goal) stage.ignite({ name: 'your-project', kind: 'globe' }, { now: calm || !state.running })
    else if (part <= 0.1 && c.goal) stage.darken(calm || !state.running)
    const gap = 0.42 / (planets.length - 1)
    planets.forEach((p, i) => stage.order(i, part >= 1 ? 1 : clamp((part - 0.22 - i * gap) / 0.34)))
  }

  let seen = ''
  function follow() {
    const [a, b, t] = between(y)
    const near = t > 0.5 ? b : a
    rest = near === a ? 1 - smooth(0, 0.5, t) : smooth(0.5, 1, t)
    if (near !== now) {
      leave(now)
      now = near
      root.dataset.side = near.side
      root.dataset.at = near.id
      Fl.planets.here(near.id)
      enter(near)
    }
    if (held) return
    state.veilGoal = shade(near)
    if (a !== b && a.close) closer(a, -1)
    let shot = shotOf(a, b, t)
    const inside = desk.near(shot)
    root.classList.toggle('indoors', inside)
    if (inside) shot = fit(shot)
    else root.classList.remove('fits')
    if (calm) {
      const key = near.id + (near.view ?? '')
      if (near.id === 'film') stage.look(shot, { cut: true })
      else if (key !== seen) stage.look(near.close ?? near.shot, { cut: true })
      seen = key
    } else if (!flight) stage.look(shot, { speed: near.id === 'film' || inside ? 9 : a === b ? 3.2 : 6 })
    else if (state.seconds > flight.end) flight = null
    example(calm ? near.order : mix(a.order, b.order, t))
  }
  /**
   * To another chapter in one flight. The page is there at once, and the camera takes its time.
   */
  let flight = null
  function go(id, { seconds = 1.7, shot } = {}) {
    const c = named(id)
    if (!c) return
    measure()
    if (c === now && Math.abs(y - c.start) < high * 0.12) return
    scrollTo({ top: c.start, behavior: 'instant' })
    y = scrollY
    if (!calm && stage.state.running) {
      const goal = shot ?? c.close ?? c.shot,
        from = desk.near(stage.camera.now),
        into = desk.near(stage.settle(goal)),
        // Into the room and out of it there is only one way: straight through the glass.
        via = from === into ? null : { shot: shots.door, part: into ? 0.62 : 0.3 },
        takes = via ? seconds + 0.5 : seconds
      flight = { end: state.seconds + takes }
      stage.look(into ? fit(goal) : goal, { seconds: takes, wide: 1, via })
      root.classList.add('jump')
      clearTimeout(go.timer)
      go.timer = setTimeout(() => root.classList.remove('jump'), takes * 1000)
    }
    follow()
  }

  // ---- What they say -----------------------------------------------------------------------------------------------------
  let queue = [],
    next = 0,
    turn = 0
  const later = (s, fn) => queue.push({ at: state.seconds + s, fn })
  /** Where the visitor speaks from: the ship, or a place on the planet. */
  const yours = (p) => () => (stage.ship.state.on > 0.5 && !stage.ship.state.task ? add(stage.ship.state.at, [0, 0.9, 0]) : stage.there(p, p.scene.voice ?? p.spots.told ?? [1.6, 19.5, 4]))
  function speak(i, [who, text], more) {
    const p = planets[i]
    if (who === 'fledgent') {
      const { at, high } = p.help
      p.nods = 1
      return talk.say(() => stage.there(p, [at[0], at[1] + high + 0.7, at[2]]), text, { who: 'Fledgent', force: true, ms: 2100 + text.length * 40, ...more })
    }
    if (who === 'you') return talk.say(yours(p), text, { who: 'You', ms: 2100 + text.length * 40, cls: 'you', ...more })
    return stage.say(i, who, text, { ms: 2100 + text.length * 40, ...more })
  }
  const tale = (i) => Fl.tales[views[i].id]
  const good = (i) => stage.part(planets[i]) > 0.98
  /** One short talk after the other on a planet. Returns how long it takes. */
  function chat(i, k, more) {
    const list = tale(i).talks[k]
    list.forEach((line, n) => later(0.1 + n * 1.25, () => good(i) || speak(i, line, { close: true, ...more })))
    return list.length * 1.25 + 2.2
  }
  /** What they say when everything has its place. Fledgent comes first. */
  function praise(i, most = phone ? 1 : 3) {
    talk.hush()
    later(0.25, () => speak(i, ['fledgent', tale(i).help], { cls: 'good', close: true, ms: 5600 }))
    tale(i).good.slice(0, most).forEach((line, n) => later(1.5 + n * 0.6, () => speak(i, line, { cls: 'good', close: true, ms: 4200 })))
    next = state.seconds + 9
  }
  /** Fledgent in the middle says something. */
  function fledgent(text) {
    talk.hush()
    center.state.hop = 1
    talk.say(() => add(center.head, [0, 2, 0]), text, { who: 'Fledgent', cls: 'good', ms: 2600 + text.length * 40, force: true })
    next = state.seconds + 5
  }
  /** All planets say the same, because they know the same. */
  function chorus(text) {
    talk.hush()
    planets.forEach((p, i) => later(0.1 + i * 0.13, () => stage.say(i, (turn + i * 3) % p.people.bits.length, text, { cls: 'good', ms: 4200, close: true })))
    turn++
    next = state.seconds + 6
  }
  /** From far away: somebody on each planet has a problem. */
  let round = 0
  function gossip() {
    // One after the other, and never two neighbors.
    const n = planets.length,
      i = (round * 3 + 5) % n,
      k = Math.floor(round / n) % 4
    round++
    if (good(i)) {
      const g = tale(i).good
      if (speak(i, g[k % g.length], { cls: 'good' })) next = state.seconds + 1.5
      return
    }
    const list = tale(i).talks[k]
    if (!speak(i, list[0])) return
    if (list[1]) later(1.3, () => now?.planet == null && speak(i, list[1]))
    next = state.seconds + (phone ? 2.6 : 1.5)
  }

  // ---- What happens in a chapter --------------------------------------------------------------------------------------------
  function enter(c) {
    queue = []
    // In the first picture the words come first, then the names of the planets, and then somebody speaks.
    next = state.seconds + (c.id === 'top' ? 1.9 : 0.9)
    turn = 0
  }
  function leave(c) {
    talk.hush()
    if (c?.close) closer(c, -1)
  }
  /** One of the problems from close by. -1 goes back to the whole planet. */
  function closer(c, k) {
    c.rows.forEach((r, i) => r.setAttribute('aria-pressed', String(i === k)))
    c.view = k
    if (k < 0) {
      c.close = null
      return
    }
    const p = planets[c.planet],
      [x, y, z] = p.spots[tale(c.planet).spots[k]],
      s = c.shot
    c.close = { ...s, at: [x * 0.82, y - 0.6, z * 0.82], far: tall ? 46 : 37, pitch: s.pitch + 0.02, face: p.face + clamp(x * 0.035, -0.3, 0.3), blur: 1.6 }
    talk.hush()
    queue = []
    if (good(c.planet)) later(0.3, () => speak(c.planet, tale(c.planet).good[k], { cls: 'good', force: true, ms: 4200 }))
    else next = state.seconds + chat(c.planet, k, { force: true })
    clearTimeout(c.timer)
    c.timer = setTimeout(() => c.view === k && closer(c, -1), 7600)
  }
  // ---- Every picture -----------------------------------------------------------------------------------------------------------
  const was = planets.map(() => null)
  stage.on('frame', () => {
    follow()
    const open = desk.near(stage.camera.now)
    extra.worlds = open ? [desk.world] : null
    extra.points = open ? desk.points : null
    planets.forEach((p, i) => {
      const g = good(i)
      if (g !== was[i]) {
        was[i] = g
        Fl.planets.mark(i, g, !calm && now?.planet === i)
      }
    })
    for (let i = queue.length - 1; i >= 0; i--)
      if (state.seconds >= queue[i].at) {
        const [q] = queue.splice(i, 1)
        q.fn()
      }
    if (held || flight || open || rest < 0.55 || state.seconds < next) return
    if (now.planet != null) {
      if (now.view >= 0 && now.close) return
      next = state.seconds + 5
      if (good(now.planet)) speak(now.planet, tale(now.planet).good[turn++ % 4], { cls: 'good' })
      else next = state.seconds + chat(now.planet, turn++ % 4) + 0.6
    } else if (now.id === 'top' || now.id === 'get') gossip()
  })
  measure()
  // The page already shows a picture of the system. So the camera begins where it sees the same, and the dark behind the
  // words is there, too.
  stage.look(shots.top, { cut: true })
  state.veil = veil(named('top'))
  return {
    measure, follow, go, closer, praise, chorus, speak, fledgent, good, desk, shots, chapters, views, named,
    /** From which side one looks at the project, so that the sun is beside it in the picture. */
    get behind() {
      return asideOf({ id: 'project', sun: 15 }, tall ? 104 : 78)
    },
    /** The picture belongs to somebody else for a while, and scrolling does not move the camera. */
    set held(v) {
      held = v
      seen = ''
      flight = null
      if (v) root.classList.remove('indoors', 'fits')
      // Then there are no words, and the sky is as bright as it is.
      state.veilGoal = v ? veils.none() : veil(now)
    },
    get held() {
      return held
    },
    get flying() {
      return !!flight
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
