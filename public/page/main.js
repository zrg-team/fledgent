/** Brings the page to life: the solar system, the pointer, the links to the planets and the film. */
;(async () => {
  const root = document.documentElement
  // The words are on the screen before the work begins.
  await new Promise((ok) => {
    requestAnimationFrame(() => setTimeout(ok))
    setTimeout(ok, 250)
  })
  const $ = (s) => document.querySelector(s),
    $$ = (s) => [...document.querySelectorAll(s)]
  const { h } = Fl.ui,
    { add } = Fl.math
  const S = Fl.signs,
    sound = Fl.sound,
    stops = Fl.planets.list
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    phone = matchMedia('(max-width: 700px)').matches || (matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 700)
  const canvas = $('#world')
  let stage = null
  try {
    stage = Fl.stage(canvas, $('#air'), { calm, phone })
  } catch (e) {
    console.warn('The star system stays a picture:', e)
  }
  const story = stage && Fl.story(stage, { phone, calm }),
    flight = Fl.flight({ stage, story, phone, calm, guide })
  // The world of the project has a name as well, as soon as the visitor has created one.
  const spots = $('#spots'),
    mine = { i: stops.length, spot: h('a.spot.mine.off', { href: '#center', tabindex: '-1', hidden: true }, h('span')) },
    places = [...stops, mine]
  mine.tag = mine.spot.firstChild
  spots.append(mine.spot)
  if (!stage) root.classList.add('still')
  root.dataset.side = 'top'
  root.dataset.at ??= 'top'

  // ---- The example project and the people on the page ------------------------------------------------------------
  const names = S.real.map((s) => s.name)
  $('#names').textContent = names.slice(0, -1).join(', ') + ' and ' + names.at(-1)

  // Each step can be read in any order. Keep the controls and the invitation still.
  const steps = $$('#center .journey button')
  const examples = $$('#center .progress-story > div')
  for (const [i, step] of steps.entries()) {
    step.disabled = false
    step.onclick = () => {
      steps.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
      examples.forEach((el, k) => el.toggleAttribute('data-away', k !== i))
    }
  }

  for (const client of S.real) $('#see .clients').append(S.canvasOf(client, 64))

  $$('.answers article').forEach((el, i) => {
    const who = Fl.team.find((b) => b.name === el.dataset.bit)
    const face = h('canvas')
    face.style.setProperty('--i', i)
    el.prepend(h('figure', { 'aria-hidden': 'true' }, Fl.bits.face(face, who, 8), h('b', who.name), who.title))
  })

  // ---- Buttons and links ---------------------------------------------------------------------------------------------
  for (const b of $$('[data-create]')) b.onclick = () => flight.create()
  $('#get [data-get]').classList.add('glass')
  if (matchMedia('(hover: none)').matches) $('#hint b').textContent = 'Tap one.'
  for (const p of stops) p.button.onclick = () => flight.solve(p.i)
  const system = /win/i.test(navigator.platform) ? 'Windows' : /mac/i.test(navigator.platform) && navigator.maxTouchPoints < 2 ? 'macOS' : /linux/i.test(navigator.platform) && !/android/i.test(navigator.userAgent) ? 'Linux' : ''
  if (system) $('#get [data-get] span').textContent = `Download for ${system}`

  /** To a chapter: the page jumps there, and the camera flies. */
  function go(id, more) {
    if (!story || stage.state.tired) return $('#' + id).scrollIntoView({ behavior: 'instant' })
    sound.play('fly')
    story.go(id, more)
    guide(story.now?.id)
    once()
    // Whoever uses the keyboard goes on from there.
    const title = id === 'film' ? play : $(`#${id} h2`)
    if (!title) return
    if (title !== play) title.tabIndex = -1
    title.focus({ preventScroll: true })
  }
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]')
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.classList.contains('skip')) return
    const id = a.hash.slice(1),
      stop = stops.find((p) => p.spot === a)
    e.preventDefault()
    if (a === advance && flight.busy && readPanel()) return
    if (a === mine.spot) return flight.visit()
    // For a ship the planets are goals, and before there is one they are places to read.
    if (stop && (flight.busy || flight.own)) return flight.fly(stop.i)
    if (flight.busy) flight.release()
    history.pushState(null, '', id === 'top' ? location.pathname + location.search : '#' + id)
    go(id)
    if (a.classList.contains('to-film')) {
      film()
      video.focus({ preventScroll: true })
    }
  })
  addEventListener('popstate', () => !flight.busy && go(location.hash.slice(1) || 'top'))

  // ---- The film ------------------------------------------------------------------------------------------------------
  const video = $('#video'),
    play = $('#play'),
    cuts = [['The bug', 0], ['Set a goal', 7], ['Your team', 12], ['Review', 17], ['Save a rule', 28], ['Results', 43]]
  video.controls = false
  function film(at) {
    root.classList.add('rolling')
    video.controls = true
    if (at != null) video.currentTime = at
    video.play().catch(() => {
      if (video.paused) {
        root.classList.remove('rolling')
        if (stage) stage.state.lazy = 0
      }
    })
    if (stage) stage.state.lazy = 4
  }
  play.onclick = () => film()
  $('#cuts').append(...cuts.map(([name, at]) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => film(at) }, name)))
  video.ontimeupdate = () => {
    const now = cuts.findLastIndex(([, at]) => video.currentTime >= at - 0.05)
    $$('#cuts button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === now && !video.paused)))
  }
  video.onended = () => {
    root.classList.remove('rolling')
    video.controls = false
    video.ontimeupdate()
    if (stage) stage.state.lazy = 0
  }
  video.onpause = () => {
    if (stage) stage.state.lazy = 0
    video.ontimeupdate()
  }
  new IntersectionObserver(([e]) => !e.isIntersecting && video.pause()).observe(video)

  // ---- Sound and pause -----------------------------------------------------------------------------------------------
  const pressed = (b, on) => b.setAttribute('aria-pressed', String(on))
  $('#sound').onclick = (e) => {
    sound.on = !sound.on
    pressed(e.currentTarget, sound.on)
    sound.play('good')
  }
  let paused = false
  function run() {
    if (!stage) return
    if (paused || document.hidden) stage.stop()
    else stage.start()
  }
  $('#pause').onclick = (e) => {
    paused = !paused
    root.classList.toggle('paused', paused)
    pressed(e.currentTarget, paused)
    e.currentTarget.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation')
    run()
  }

  // ---- Scrolling and size --------------------------------------------------------------------------------------------
  // A visible next stop also works with a tap or the keyboard.
  const advance = $('#advance')
  const namesById = new Map([
    ['top', 'Back to top'], ...stops.map((p) => [p.id, p.name]), ['center', 'Solution'],
    ['see', 'Why try Fledgent?'], ['film', 'Film'], ['faq', 'Questions'], ['get', 'Get started'],
  ])
  const route = [...namesById.keys()]
  const gesture = matchMedia('(hover: none)').matches ? 'Swipe up' : 'Scroll'
  const panels = [$('#ready'), $('#solved')]
  const remainingPanel = () => panels.find((el) => !el.hidden && el.scrollHeight - el.clientHeight - el.scrollTop > 2)
  let current = 'top'
  function guide(id = current) {
    current = id
    const panel = flight.busy && remainingPanel()
    let next = route[route.indexOf(id) + 1]
    if (flight.busy) next = panel?.id ?? flight.next
    else if (id === 'get') next = scrollY + innerHeight >= root.scrollHeight - 2 ? 'top' : 'get'
    advance.hidden = !next
    if (!next) return
    let label = gesture + ' · ' + namesById.get(next)
    if (panel) label = gesture + ' for more'
    else if (next === 'top') label = namesById.get(next)
    else if (!flight.busy && id === 'top') label = gesture + ' to explore'
    if (advance.getAttribute('href') !== '#' + next) advance.setAttribute('href', '#' + next)
    const span = advance.querySelector('span')
    if (span.textContent !== label) span.textContent = label
  }
  const panelSize = new ResizeObserver(() => {
    if (flight.busy) guide()
  })
  for (const panel of panels) {
    panel.addEventListener('scroll', () => guide(), { passive: true })
    panelSize.observe(panel)
    for (const child of panel.children) panelSize.observe(child)
  }
  function readPanel() {
    const panel = remainingPanel()
    if (!panel) return false
    panel.scrollBy({ top: panel.clientHeight * 0.8, behavior: calm ? 'instant' : 'smooth' })
    return true
  }
  const top = () => {
    root.classList.toggle('moved', scrollY > 30)
    if (flight.busy) {
      // Keep ordinary panel scrolling local. Only actual page movement exits the demo.
      const next = flight.next
      if (next && scrollY >= 50 && !$('dialog[open]')) {
        if (readPanel()) return scrollTo({ top: 0, behavior: 'instant' })
        flight.release()
        go(next)
      }
      return
    }
    if (!stage || stage.state.tired) {
      const chapter = [...document.querySelectorAll('main > section')].findLast((el) => el.getBoundingClientRect().top <= innerHeight / 2)
      guide(chapter?.id ?? 'top')
    } else if (current === 'get') guide()
  }
  let still = 0,
    wait = 0, // how much happens before the next picture, in seconds
    seen = null,
    ending = 0
  /** A star system that stands still follows the page all the same, one picture at a time. */
  const once = (seconds = 0) => {
    if (!stage || stage.state.running || stage.state.tired) return
    wait = Math.max(wait, seconds)
    still ||= requestAnimationFrame(() => {
      story.follow()
      stage.still(story.now === seen ? wait : 2.6)
      seen = story.now
      still = wait = 0
      hush()
    })
  }
  /** What somebody said there goes away in the end. */
  const hush = () => {
    clearTimeout(ending)
    if (stage.talk.count && !stage.state.running) ending = setTimeout(() => (stage.talk.frame(), hush()), 300)
  }
  // Whatever a click starts, there is a picture of its beginning, its middle and its end.
  addEventListener('click', () => {
    if (stage?.state.running) return
    for (const [ms, seconds] of [[30, 2.4], [1300, 1], [3200, 1]]) setTimeout(() => once(seconds), ms)
  })
  addEventListener('scroll', () => (top(), once()), { passive: true })
  // Allow consecutive wheel ticks to travel together. Otherwise a browser can snap back after
  // every tick, keeping a slow reader on the same planet indefinitely.
  let settling = 0, wheelStart, distance
  function settleWheel() {
    settling = 0
    root.classList.remove('wheeling')
    // A short, deliberate gesture on a chapter that fits should advance one stop. Leave long
    // gestures and the middle of long answers to native scrolling.
    if (!wheelStart || story.now !== wheelStart || flight.busy || !root.classList.contains('live') || $('dialog[open]')) return
    if (Math.abs(distance) < 60) return
    const next = story.chapters[story.chapters.indexOf(wheelStart) + Math.sign(distance)]
    if (!next) return
    if (wheelStart.id === 'faq') {
      const box = wheelStart.words.getBoundingClientRect()
      if (distance > 0 ? box.bottom > innerHeight - 64 : box.top < 58) return
    } else if (wheelStart.id !== 'get' && wheelStart.headroom + wheelStart.words.offsetHeight > innerHeight) return
    // Coming back from the footer, land on the last answer.
    const end = next.id === 'faq' && distance < 0 ? next.words.getBoundingClientRect().bottom + scrollY - innerHeight + 70 : 0
    scrollTo({ top: Math.max(next.start, end) })
  }
  addEventListener('wheel', (e) => {
    if (!e.deltaY || e.ctrlKey || flight.busy || e.target.closest?.('dialog')) return
    if (!settling) {
      wheelStart = story?.now ?? story?.named(root.dataset.at)
      distance = 0
      root.classList.add('wheeling')
    }
    distance += e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? innerHeight : 1)
    clearTimeout(settling)
    // Give any snap already in progress time to finish before starting another.
    settling = setTimeout(settleWheel, 250)
  }, { passive: true })
  let sizes = 0
  const resize = () => {
    cancelAnimationFrame(sizes)
    sizes = requestAnimationFrame(() => {
      if (!stage || stage.state.tired) return
      stage.resize()
      story.measure()
      // With another font the names have another width.
      for (const p of stops) p.half = 0
      checked = 0
      once()
    })
  }
  let checked = 0
  addEventListener('resize', resize)
  document.fonts?.ready.then(resize)
  const observer = new ResizeObserver(resize)
  observer.observe($('main'))
  // The answer to a problem can take more lines than the question, even in a fixed-height chapter.
  for (const c of story?.chapters ?? []) observer.observe(c.words)
  top()
  /** Somebody was faster than this page. */
  const catchUp = () => {
    removeEventListener('click', early.keep)
    early.button?.click()
  }
  if (!stage) return catchUp()

  // ---- Words are never covered -----------------------------------------------------------------------------------------
  let solid = []
  /** Everything on top of the picture that is there right now. */
  function covers() {
    const now = performance.now()
    if (now - checked > 220) {
      checked = now
      const at = story.now,
        busy = root.classList.contains('busy')
      solid = [$('.top'), advance, $('#hud'), $('#solved'), $('#ready'), !busy && $('#top .words'), !busy && at?.id !== 'top' && at?.words]
        .filter((el) => el && !el.hidden)
        .map((el) => {
          const b = el.getBoundingClientRect()
          // Words at the side have this side for themselves, all the way up and down.
          if (busy || el !== at?.words || (at.side !== 'left' && at.side !== 'right')) return b
          // Or everything below, where they are under the picture.
          if (story.tall) return { left: 0, right: innerWidth, top: b.top, bottom: innerHeight, width: b.width }
          return { left: at.side === 'left' ? 0 : b.left, right: at.side === 'left' ? b.right : innerWidth, top: 0, bottom: innerHeight, width: b.width }
        })
        .filter((b) => b.width && b.bottom > 0 && b.top < innerHeight)
    }
    return solid
  }
  /** Fledgent in the middle and the project with its name, where one sees them well. Nobody speaks in front of them. */
  function built() {
    const { center, project } = stage,
      size = Fl.orbits.SUN
    const from = (low, high, half) => {
      const foot = stage.where(low),
        roof = foot && stage.where(high),
        wide = roof ? stage.sizeOf(half, foot[2]) : 0
      return wide > 30 ? [{ left: foot[0] - wide, right: foot[0] + wide, top: roof[1], bottom: foot[1] }] : []
    }
    return [
      ...(center.state.lit > 0.5 && center.state.here > 0.5 ? [...from([0, (center.FLOOR - 1.4) * size, 0], [0, center.FEET * size, 0], 12.4 * size), ...from([0, center.FEET * size, 0], center.head, 6.6 * size)] : []),
      // And Fledgent on the planet that one looks at.
      ...stage.planets.flatMap(({ helps, close, help, size, i }) => (helps > 0.5 && close > 0.5 ? from(stage.there(stage.planets[i], help.at), stage.there(stage.planets[i], add(help.at, [0, help.high, 0])), help.high * 0.52 * size) : [])),
      ...(project?.now && project.shown ? from(stage.there(project, [0, project.FLOOR, 0]), stage.there(project, project.head), 8 * project.size) : []),
    ]
  }
  stage.where.busy = (x, y, w) =>
    [...covers(), ...built()].some((b) => x + w / 2 > b.left - 6 && x - w / 2 < b.right + 6 && y + 26 > b.top && y - 30 < b.bottom) ||
    tags().some((b) => x + w / 2 > b.x - b.w && x - w / 2 < b.x + b.w && y + 22 > b.y && y - 24 < b.y + 28)

  // ---- The planets as links --------------------------------------------------------------------------------------------
  let shown = false
  spots.classList.add('off')
  spots.inert = true
  /** Where the names of the planets are, so that nobody speaks over them. */
  const tags = () => (shown ? places.filter((p) => p.y != null && !p.off).map((p) => ({ x: p.x + p.side, y: p.foot, w: p.half })) : [])
  /**
   * The planets move, and so do their names. Who would stand over words has none for a moment. Who would stand over the
   * name of a planet further in front shows it only to somebody who points at the planet. It takes a bit more room to
   * come back than to stay.
   */
  function sort() {
    // Fledgent in the middle and its name are free of other names.
    const taken = shown && stage.center.state.goal ? built().slice(0, 2) : [],
      words = covers()
    for (const p of places.filter((p) => p.y != null).sort((a, b) => (b === mine) - (a === mine) || a.far - b.far)) {
      const gap = p.off ? 12 : 3,
        x = p.x + p.side,
        box = { left: x - p.half - gap, right: x + p.half + gap, top: p.foot - gap, bottom: p.foot + 32 + gap },
        over = (b) => box.right > b.left && box.left < b.right && box.bottom > b.top && box.top < b.bottom
      hide(p, p.spot === document.activeElement ? '' : words.some(over) ? 'off' : taken.some(over) ? 'shy' : '')
      if (!p.off) taken.push(box)
    }
  }
  function hide(p, how) {
    if (how === p.off) return
    p.off = how
    for (const k of ['off', 'shy']) p.spot.classList.toggle(k, k === how)
    if (p === mine) p.spot.tabIndex = how === 'off' ? -1 : 0
  }
  function place() {
    const { far, shift } = stage.camera.now,
      goal = story.shots.top,
      // The names come when the camera is there. On its way they would fly over the words.
      there = shown || (far < goal.far * 1.003 && Math.hypot(shift[0] - goal.shift[0], shift[1] - goal.shift[1]) < 0.006),
      on = !inRoom() && far > 150 && (flight.busy ? flight.chooses : story.now?.id === 'top' && story.rest > 0.5 && there)
    if (on !== shown) {
      shown = on
      spots.classList.toggle('off', !on)
      spots.inert = !on
    }
    if (!on) return
    // Before anything moves, or the browser would have to lay out the page once more.
    covers()
    const { width, height } = stage.box
    const { name } = flight
    if (name && name !== mine.name) {
      mine.tag.textContent = mine.name = name
      mine.spot.hidden = false
      mine.half = 0
    }
    for (const p of places) {
      const w = p === mine && !(name && stage.project?.shown) ? null : stage.bodies[p.i],
        at = w && stage.where([w.at[0], w.at[1] + (p === mine ? 6 : 3) * w.size, w.at[2]]),
        size = at ? Math.round(stage.sizeOf(w.R * w.size * (p === mine ? 3 : 2.5), at[2])) : 0,
        // This much of it has to be in the picture. A planet that has left it has no name there.
        least = size * 0.3
      p.y = null
      if (!at || at[0] < -least || at[0] > width + least || at[1] < -least || at[1] > height + least) {
        hide(p, 'off')
        continue
      }
      p.x = at[0]
      p.y = at[1]
      p.far = at[2]
      p.half ||= p.tag.offsetWidth / 2
      // At the edge the name moves in, so that one can read all of it, also beside the buttons below.
      const up = Math.round(Math.min(0, height - 38 - p.y - size / 2)),
        room = p.y + size / 2 + up + 30 > height - 72 ? 106 : 6,
        // The name of the project goes away from the middle, where the name of Fledgent is.
        out = p === mine ? Math.max(-1, Math.min(1, (p.x - (stage.where([0, 0, 0])?.[0] ?? p.x)) / 30)) * p.half * 0.85 : 0,
        side = Math.round(Math.max(p.half + room - p.x, Math.min(out, width - p.half - 6 - p.x)))
      p.foot = p.y + size / 2 + up
      if (up !== p.up) p.spot.style.setProperty('--up', (p.up = up) + 'px')
      if (side !== p.side) p.spot.style.setProperty('--side', (p.side = side) + 'px')
      if (size !== p.size) p.spot.style.setProperty('--size', (p.size = size) + 'px')
      p.spot.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`
    }
    sort()
  }
  const point = (i) => stage.bodies.forEach((p) => (p.pointed = p.i === i))
  for (const p of places) {
    for (const k of ['pointerenter', 'focus']) p.spot.addEventListener(k, () => (point(p.i), sort()))
    for (const k of ['pointerleave', 'blur']) p.spot.addEventListener(k, () => point(-1))
    // Another word, another width.
    new MutationObserver(() => (p.half = 0)).observe(p.tag, { childList: true })
  }

  // ---- The pointer ---------------------------------------------------------------------------------------------------
  const cam = stage.camera
  const inRoom = () => story.desk.near(cam.now)
  let hold = null,
    looked = 0
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const flat = inRoom() || calm
    cam.lookGoal = flat ? [0, 0] : [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1]
    stage.state.pointer = [e.clientX, e.clientY]
  })
  document.addEventListener('pointerleave', () => (stage.state.pointer = null))
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return
    hold = { x: e.clientX, y: e.clientY, turn: [...cam.turnGoal], far: 0 }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (hold) {
      const dx = e.clientX - hold.x,
        dy = e.clientY - hold.y
      hold.far = Math.max(hold.far, Math.hypot(dx, dy))
      if (hold.far < 6 || inRoom()) return
      canvas.classList.add('held')
      cam.turnGoal = [hold.turn[0] - dx * 0.0046, Math.max(-0.3, Math.min(0.7, hold.turn[1] + dy * 0.003))]
      once()
      return
    }
    const now = performance.now()
    if (now - looked < 60 || e.pointerType === 'touch') return
    looked = now
    const it = inRoom() ? {} : stage.under(e.clientX, e.clientY)
    stage.state.plusHover = !!it.plus
    if (!shown) point(it.planet ?? (it.project ? mine.i : -1))
    canvas.classList.toggle('over', !!it.plus || !!it.project || !!it.center || it.planet != null)
  })
  const before = ['I only read my own file.', 'Ask the others. I did not.', 'Nobody told me that.', 'I was here first. I think.'],
    after = ['We all know that.', 'All clear here!', 'Ask anybody. Same answer.', 'This is fun now.'],
    /** What Fledgent says to whoever clicks it. */
    hello = ['You lead. I hold it together.', 'Tell me once. I tell all of them.', 'Choose a planet. I help you there.']
  let said = 0
  const drop = (e) => {
    canvas.classList.remove('held')
    const was = hold
    hold = null
    if (!was || was.far > 7 || e.type === 'pointercancel' || inRoom()) return
    const { clientX: x, clientY: y } = e,
      it = stage.under(x, y)
    if (it.plus) return flight.create()
    if (flight.busy) {
      if (it.planet != null) flight.fly(it.planet)
      else if (it.project) flight.visit()
      else if (!flight.chooses) flight.board()
      else if (it.center) story.fledgent(hello[said++ % 3])
      return
    }
    // Somebody on the planet who is in the picture: they have something to say.
    const who = stage.bitAt(x, y)
    if (who) {
      const list = story.good(who.p.i) ? after : before
      sound.play('hop')
      story.speak(who.p.i, [who.b.i % who.p.people.bits.length, list[said++ % 4]], { force: true, cls: list === after ? 'good' : '' })
      return once()
    }
    // The project in the chapters is only an example. Whoever wants it gets one of their own.
    if (it.project) return flight.own ? flight.visit() : flight.create()
    if (it.center) {
      if (story.now?.id !== 'center') return go('center')
      sound.play('hop')
      story.fledgent(flight.own ? hello[said++ % 3] : 'Create a project, and I help you with it.')
      return once()
    }
    if (it.planet == null) return
    if (flight.own && story.now?.id === 'top') return flight.fly(it.planet)
    if (story.now?.planet !== it.planet) {
      history.pushState(null, '', '#' + stops[it.planet].id)
      return go(stops[it.planet].id)
    }
    if (flight.own) flight.solve(it.planet)
  }
  canvas.addEventListener('pointerup', drop)
  canvas.addEventListener('pointercancel', drop)
  canvas.addEventListener('pointerleave', () => {
    stage.state.plusHover = false
    canvas.classList.remove('over')
    if (!shown) point(-1)
  })
  // The problems of a planet, from close by.
  for (const c of story.chapters)
    c.rows?.forEach((r, k) => (r.onclick = () => {
      sound.play('hop')
      story.closer(c, c.view === k && c.close ? -1 : k)
      once()
    }))

  let chapter = null
  stage.on('frame', () => {
    place()
    // In the next chapter the camera looks straight again.
    if (story.now === chapter) return
    chapter = story.now
    guide(chapter?.id ?? 'top')
    cam.turnGoal = [0, 0]
    checked = 0
  })

  // The browser stops for a moment when it has to draw something of a new kind. So everything that comes further below
  // is drawn once right away, where nobody sees it, and is gone before anybody scrolls.
  const copies = h('div.early', { 'aria-hidden': 'true', inert: '' })
  for (const el of $$('.issues, .tool, .cuts, .answers article:first-child, .last footer')) {
    if (el.matches('.issues') && copies.querySelector('.issues')) continue
    const copy = el.cloneNode(true)
    for (const e of [copy, ...copy.querySelectorAll('[id]')]) e.removeAttribute('id')
    const faces = el.querySelectorAll('canvas')
    copy.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d').drawImage(faces[i], 0, 0))
    copy.querySelector('button')?.setAttribute('aria-pressed', 'true')
    copies.append(copy)
  }
  copies.append(...flight.copies())
  document.body.append(copies)
  setTimeout(() => copies.remove(), 1600)

  // Whoever comes with a link to a chapter sees it at once.
  const link = location.hash.length > 1 && story.named(location.hash.slice(1))
  if (link) {
    const to = () => (story.measure(), scrollTo({ top: link.start, behavior: 'instant' }))
    to()
    document.fonts?.ready.then(() => setTimeout(to, 60))
  }

  // ---- Off we go -------------------------------------------------------------------------------------------------------
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    stage.tire()
  })
  stage.on('tired', () => {
    root.classList.add('still')
    root.classList.remove('live', 'ship')
    // The names stand below each other now, and no longer at their planets.
    spots.classList.remove('off')
    spots.inert = false
    mine.spot.remove()
    for (const p of stops) p.spot.removeAttribute('style')
  })
  document.addEventListener('visibilitychange', run)
  // Until the graphics card is ready there is a picture, and now it comes alive.
  const show = () => root.classList.add('live')
  if (calm) {
    // Without movement: everything is in its place, and a new picture comes only when something changes.
    stage.state.clock = 60
    paused = true
    $('#pause').hidden = true
    show()
    once()
  } else run()
  if (stage.awake) requestAnimationFrame(show)
  else stage.on('awake', show)
  Object.assign(Fl, { page: { stage, story, flight } })
  catchUp()
})()
