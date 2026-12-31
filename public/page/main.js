/** Brings the page to life: the village, the pointer, the small tools in the chapters and the film. */
;(async () => {
  const root = document.documentElement
  // The words are on the screen before the work begins.
  await new Promise((ok) => {
    requestAnimationFrame(() => setTimeout(ok))
    setTimeout(ok, 250)
  })
  const $ = (s) => document.querySelector(s),
    $$ = (s) => [...document.querySelectorAll(s)]
  const { h } = Fl.ui
  const S = Fl.signs,
    sound = Fl.sound
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    phone = matchMedia('(max-width: 700px)').matches || (matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 700)
  const canvas = $('#world')
  let stage = null
  try {
    stage = Fl.stage(canvas, $('#air'), { calm, phone })
  } catch (e) {
    console.warn('The village stays a picture:', e)
  }
  const story = stage && Fl.story(stage, { phone, calm }),
    lead = stage && Fl.lead(stage, { phone, calm }),
    builder = Fl.builder({ stage, story, lead, phone, calm })
  if (!stage) root.classList.add('still', 'go')
  root.dataset.side = 'top'

  // ---- Everybody who is there, and everybody who may come ------------------------------------------------------------
  const names = S.real.map((s) => s.name)
  $('#names').textContent = names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
  $('#marks').append(
    ...S.all.map((s, i) => {
      const c = S.canvasOf(s, 68)
      c.title = s.name
      c.style.setProperty('--i', i)
      return c
    }),
  )
  $('#today').append(
    ...S.real.map((s) => h('span', S.canvasOf(s, 58), s.name)),
    ...[S.free[1], S.free[8], S.free[0]].map((s) => h('span.yours', S.canvasOf(s, 58), s.name)),
  )

  $$('.answers article').forEach((el, i) => {
    const who = Fl.team.find((b) => b.name === el.dataset.bit)
    const canvas = h('canvas')
    canvas.style.setProperty('--i', i)
    el.prepend(h('figure', { 'aria-hidden': 'true' }, Fl.bits.face(canvas, who, 8), h('b', who.name), who.title))
  })

  // ---- Making something --------------------------------------------------------------------------------------------
  for (const b of $$('[data-create]')) b.onclick = () => builder.create()
  const system = /win/i.test(navigator.platform) ? 'Windows' : /mac/i.test(navigator.platform) && navigator.maxTouchPoints < 2 ? 'macOS' : /linux/i.test(navigator.platform) && !/android/i.test(navigator.userAgent) ? 'Linux' : ''
  if (system) $('#get [data-get] span').textContent = `Download for ${system}`

  // ---- The tools in the chapters -------------------------------------------------------------------------------------
  const tell = $('#tell'),
    rule = $('#rule')
  tell.onsubmit = (e) => {
    e.preventDefault()
    const text = (rule.value.trim() || rule.placeholder).replace(/([^.!?…])$/, '$1.')
    story?.tell(text)
    sound.play('good')
    $('#told').textContent = `All ${S.all.length} of them: “${text}”`
    rule.blur()
  }

  const word = $('#word'),
    share = $('#share')
  let typing = 0
  /** They write while one types. */
  function write() {
    clearTimeout(typing)
    const text = word.value.trim(),
      n = story?.write(text)
    $('#wrote').replaceChildren(...(n && text ? [`${n} Bits wrote “${stage.air.word.toUpperCase()}”.`, h('span.more', ' Nobody asked why.')] : []))
    share.hidden = !n || !text
  }
  /** A link that brings the word with it. It stays in the address of the page and is sent to nobody. */
  share.onclick = async () => {
    const link = location.href.split('#')[0] + '#say=' + encodeURIComponent(word.value.trim())
    let done = 'The link is copied. Send it to somebody who looks up.'
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      history.replaceState(null, '', link)
      done = 'The link is in the address bar now.'
    }
    $('#wrote').textContent = done
    share.hidden = true
  }
  /** Whoever comes with such a link sees the word first. */
  function arrive() {
    const text = [...(new URLSearchParams(location.hash.slice(1)).get('say') ?? '')].slice(0, 14).join('').trim()
    if (!text || !stage) return
    const to = () => scrollTo({ top: story.chapters.find((c) => c.id === 'sky').middle, behavior: 'instant' })
    to()
    // With the right letters the page is a little longer or shorter.
    document.fonts?.ready.then(() => setTimeout(to, 60))
    story.write(text)
    $('#wrote').textContent = 'Somebody had this written in the sky for you.'
  }
  word.oninput = () => {
    clearTimeout(typing)
    typing = setTimeout(write, 420)
  }
  $('#write').onsubmit = (e) => {
    e.preventDefault()
    word.value ||= word.placeholder
    write()
    sound.play('work')
    word.blur()
  }

  const jobs = ['Planner', 'Builder', 'Designer', 'Reviewer', 'Tester', 'Guard', 'Writer', 'Researcher']
  const team = story?.meet.team ?? [11, 0, 3, 1, 2, 4, 6, 7]
  $('#faces').append(
    ...team.map((i, k) =>
      h(
        'button',
        {
          type: 'button', 'aria-pressed': 'false',
          onclick: (e) => {
            $$('#faces button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)))
            story?.choose(k)
            sound.play('hop')
          },
        },
        Fl.bits.face(h('canvas', { 'aria-hidden': 'true' }), Fl.team[i], 6),
        h('b', Fl.team[i].name),
        jobs[k],
      ),
    ),
  )

  // Color words that keep the light and the dark of each brick.
  const { rgb, hex, mix } = Fl.math
  const light = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
  const toned = (steps) => (b) => {
    const l = Math.min(1, light(rgb(b.hex)) * 1.04) * (steps.length - 1),
      i = Math.min(steps.length - 2, Math.floor(l)),
      a = rgb(steps[i]),
      c = rgb(steps[i + 1])
    return hex(a.map((v, k) => mix(v, c[k], l - i)))
  }
  const rainbow = ['#ff5d5d', '#ff9c42', '#ffd84a', '#9be05a', '#4fd6c0', '#5bb7ff', '#a57bff', '#ff7fc4']
  const wishes = [
    { name: 'Pink', color: '#ff8fbd', paint: toned(['#3b1836', '#b0407e', '#ff8fbd', '#ffe3ef']), says: ['Pink it is. Finally.', 'My favorite. All of them are.'] },
    { name: 'Gold', color: '#ffc84a', paint: toned(['#33200f', '#a4641b', '#ffc23d', '#fff0b3']), says: ['Shiny! The invoice stays at zero.', 'Is it real? No. Is it nice? Yes.'] },
    { name: 'A rainbow', color: 'linear-gradient(135deg,#ff5d5d,#ffd84a,#4fd6c0,#a57bff)', paint: (b) => (light(rgb(b.hex)) < 0.22 ? b.hex : rainbow[(Math.floor(b.y * 0.85 + b.x * 0.18) + 80) % rainbow.length]), says: ['All of them? All of them.', 'I could not decide either.'] },
    { name: 'Bigger', color: '#d1fe69', bigger: true, says: ['Bigger. As you wish.', 'The logo, too?', 'It will not fit on the island.'] },
    { name: 'As it was', color: '#8794ab', says: ['Version one was fine, I said it.', 'Undo is my cardio.'] },
  ]
  let paint = null,
    scale = 1,
    said = 0
  /** What the visitor wants. Returns where in the project they point, or nothing if there is no project. */
  function want(w, at) {
    const project = stage?.state.project
    if (!project?.done) return
    if (project !== want.of) {
      paint = null
      scale = 1
      want.of = project
    }
    const { site } = stage
    if (w.bigger) scale = scale > 1.3 ? 1 : scale * 1.2
    else {
      paint = w.paint ?? null
      if (!w.paint) scale = 1
    }
    return at ?? [site.x - 1.6, project.work.high * 0.58, site.z + 3.4]
  }
  function wish(w, at) {
    const spot = want(w, at)
    if (!spot) return
    // Whoever changes their mind in the middle gets the new wish at once.
    const mine = (wish.last = (wish.last ?? 0) + 1),
      later = (fn, ms) => setTimeout(() => mine === wish.last && fn(), ms)
    stage.talk.hush()
    stage.talk.drop('spot')
    later(() => stage.talk.label('spot', spot, w.bigger ? 'Bigger, please' : w.paint ? `Make it ${w.name === 'A rainbow' ? 'a rainbow' : w.name.toLowerCase()}` : 'As it was, please', { cls: 'point' }), 270)
    later(() => {
      stage.change(spot, paint, { scale })
      sound.play('work')
      stage.army.cheer(spot[0], spot[2], stage.state.seconds)
      const { site, flag } = stage
      let n = 0
      for (const { bearer: b } of [...stage.army.squads].filter((s) => !s.islet).sort((a, b) => Math.hypot(a.bearer.x - flag.x, a.bearer.z - flag.z) - Math.hypot(b.bearer.x - flag.x, b.bearer.z - flag.z))) {
        if (n > 1) break
        if (Math.abs(b.x - site.x) > 6 && stage.talk.say(() => stage.head(b, 1), w.says[(said + n) % w.says.length], { sign: b.sign, ms: 3200 })) n++
      }
      said++
    }, 820)
    later(() => stage.talk.drop('spot'), 2300)
  }
  $('#paint div').append(
    ...wishes.map((w) => h('button', { type: 'button', style: `--c:${w.color}`, onclick: () => wish(w) }, h('i', { 'aria-hidden': 'true' }), w.name)),
  )

  // ---- The small window that runs the village --------------------------------------------------------------------------
  const panel = Fl.panel({
    stage,
    story,
    phone,
    paint(name) {
      const spot = want(wishes.find((w) => w.name === name))
      if (spot) stage.change(spot, paint, { scale })
    },
  })

  // ---- The film ------------------------------------------------------------------------------------------------------
  const video = $('#video'),
    play = $('#play'),
    cuts = [['Add a project', 3], ['It learns', 15], ['Your team', 27], ['Tasks', 33], ['Results', 42]]
  function film(at) {
    root.classList.add('rolling')
    video.controls = true
    if (at != null) video.currentTime = at
    video.play().catch(() => {})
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
    pressed(e.currentTarget, paused)
    e.currentTarget.setAttribute('aria-label', paused ? 'Play the animation' : 'Pause the animation')
    run()
  }

  // ---- Scrolling and size --------------------------------------------------------------------------------------------
  const top = () => root.classList.toggle('moved', scrollY > 30)
  let still = 0,
    wait = 0, // how much happens before the next picture, in seconds
    seen = null,
    ending = 0
  /** A village that stands still follows the page all the same, one picture at a time. */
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
    for (const [ms, seconds] of [[30, 2.4], [1300, 1], [3200, 1], [5600, 1]]) setTimeout(() => once(seconds), ms)
  })
  addEventListener('scroll', () => (top(), once()), { passive: true })
  let sizes = 0
  const resize = () => {
    cancelAnimationFrame(sizes)
    sizes = requestAnimationFrame(() => {
      stage?.resize()
      story?.measure()
      once()
    })
  }
  addEventListener('resize', resize)
  document.fonts?.ready.then(resize)
  // An answer that opens makes the page longer.
  new ResizeObserver(resize).observe($('main'))
  top()
  if (!stage) return

  // ---- Words are never covered -----------------------------------------------------------------------------------------
  let solid = [],
    checked = 0
  /** Everything on top of the village that is there right now. */
  function covers() {
    const now = performance.now()
    if (now - checked > 220) {
      checked = now
      const at = story.now,
        busy = root.classList.contains('busy')
      solid = [$('.top'), $('#hud'), $('#ready'), ...(busy ? [] : [$('#top .words'), $('#crew')]), at?.id !== 'top' && at?.words]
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
  stage.where.busy = (x, y, w) => covers().some((b) => x + w / 2 > b.left - 6 && x - w / 2 < b.right + 6 && y + 26 > b.top && y - 30 < b.bottom)

  // ---- The pointer ---------------------------------------------------------------------------------------------------
  const cam = stage.camera,
    { pointer } = stage
  let hold = null,
    looked = 0
  const inRoom = () => story.desk.near(cam.now)
  let mouse = null
  /**
   * The flag goes where the pointer is. Behind words nobody would see it, and in front of the team it would hide
   * everybody, so there it waits in its place.
   */
  function follow(e) {
    mouse = [e.clientX, e.clientY]
    aim()
  }
  function aim() {
    if (!mouse || inRoom() || document.querySelector('dialog[open]')) return
    const [x, y] = mouse
    pointer.air = mouse
    if (story.now?.id === 'team' || stage.overAir(x, y) || covers().some((b) => x > b.left - 20 && x < b.right + 20 && y > b.top - 12 && y < b.bottom + 12)) lead.stay(story.now?.at)
    else lead.to(x, y)
  }
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const flat = inRoom() || calm
    cam.lookGoal = flat ? [0, 0] : [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1]
    if (stage.state.running) follow(e)
  })
  document.addEventListener('pointerleave', () => {
    mouse = pointer.air = null
    lead.stay()
  })
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return
    hold = { x: e.clientX, y: e.clientY, turn: [...cam.turnGoal], far: 0 }
    canvas.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch' || !stage.state.running) follow(e)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (hold) {
      const dx = e.clientX - hold.x,
        dy = e.clientY - hold.y
      hold.far = Math.max(hold.far, Math.hypot(dx, dy))
      // A finger leads, and the mouse turns the island.
      if (e.pointerType === 'touch') return follow(e)
      if (hold.far < 5 || inRoom()) return
      canvas.classList.add('held')
      cam.turnGoal = [hold.turn[0] - dx * 0.0046, Math.max(-0.2, Math.min(0.6, hold.turn[1] + dy * 0.003))]
      once()
      return
    }
    const now = performance.now()
    if (now - looked < 70 || e.pointerType === 'touch') return
    looked = now
    const it = inRoom() ? {} : stage.under(e.clientX, e.clientY)
    stage.state.plusHover = !!it.plus
    canvas.classList.toggle('over', !!(it.plus || (it.project && story.now?.id === 'look')))
  })
  const drop = (e) => {
    canvas.classList.remove('held')
    const h_ = hold
    hold = null
    const flies = !!h_ && h_.far < 7 && e.type !== 'pointercancel' && stage.overAir(e.clientX, e.clientY) && stage.air.scatter()
    // Where the finger was last, the flag stays.
    if (e.pointerType === 'touch') {
      mouse = pointer.air = null
      lead.stay()
    }
    if (flies) {
      sound.play('hop')
      return once()
    }
    if (!h_ || h_.far > 6 || e.type === 'pointercancel' || inRoom()) return
    const it = stage.under(e.clientX, e.clientY)
    if (it.plus) return builder.create()
    if (it.project && story.now?.id === 'look') return wish(wishes[(said + 1) % 3], it.at)
    // A finger has something to say to them only now and then, because it is there to lead.
    if (it.bit && (e.pointerType !== 'touch' || Math.random() < 0.3)) stage.touch(it.bit)
    lead.cheer()
    sound.play('hop')
    once()
  }
  canvas.addEventListener('pointerup', drop)
  canvas.addEventListener('pointercancel', drop)
  canvas.addEventListener('pointerleave', () => {
    stage.state.plusHover = false
    canvas.classList.remove('over')
  })
  // In the next chapter the camera looks straight again.
  let chapter = null,
    place = null
  stage.on('frame', () => {
    const { now } = story
    // Each chapter has a place where everybody stands until the visitor leads them away.
    if (now?.at !== place) {
      place = now?.at
      if (place) pointer.place = place
    }
    if (now === chapter) return
    chapter = now
    cam.turnGoal = [0, 0]
    checked = 0
    // The words are somewhere else now, and the mouse is still where it was.
    if (stage.state.running) aim()
    else lead.stay(now?.at)
  })

  // The browser stops for a moment when it has to draw something of a new kind. So everything that comes further below
  // is drawn once right away, where nobody sees it, and is gone before anybody scrolls.
  const early = h('div.early', { 'aria-hidden': 'true', inert: '' })
  for (const el of $$('.tool, .cuts, .answers article:first-child, .last footer')) {
    const copy = el.cloneNode(true)
    for (const e of [copy, ...copy.querySelectorAll('[id]')]) e.removeAttribute('id')
    const faces = el.querySelectorAll('canvas')
    copy.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d').drawImage(faces[i], 0, 0))
    copy.querySelector('button')?.setAttribute('aria-pressed', 'true')
    early.append(copy)
  }
  early.append(...builder.copies())
  document.body.append(early)
  setTimeout(() => early.remove(), 1600)

  addEventListener('hashchange', arrive)
  arrive()

  // ---- Off we go -------------------------------------------------------------------------------------------------------
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    stage.tire()
  })
  stage.on('tired', () => {
    root.classList.add('still', 'go')
    root.classList.remove('live')
  })
  document.addEventListener('visibilitychange', run)
  if (calm) {
    // Without movement: everything is in its place, and a new picture comes only when something changes.
    stage.state.clock = 60
    paused = true
    $('#pause').hidden = true
    once()
  } else run()
  // The village appears as soon as the graphics card is ready for it, and the headline is built with it.
  const show = () => root.classList.add('live', 'go')
  if (stage.awake) requestAnimationFrame(show)
  else {
    stage.on('awake', show)
    setTimeout(() => root.classList.add('go'), 1400)
  }
  Object.assign(Fl, { page: { stage, story, builder, lead, panel } })
})()
