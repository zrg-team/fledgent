/**
 * From the simulated window into the village: the project folder flies to the plot, and from there order runs over the
 * island. Everybody knows the same, the places of the project rise, and then all of them build it. Afterwards one can
 * ask any of them the same thing.
 */
Fl.builder = ({ stage, story, lead, phone, calm }) => {
  const { h, folder, number, beat } = Fl.ui
  const $ = (s) => document.querySelector(s)
  const root = document.documentElement,
    sound = Fl.sound,
    S = Fl.signs.all
  const hud = $('#hud'),
    ready = $('#ready'),
    dialog = $('#try')
  const goal = { dim: 0, blur: 0 }
  /** Without a village the page goes the same way, only straight to the result. */
  const lives = () => !!stage && !stage.state.tired,
    /** Somebody has stopped it, or does not want any movement. Then there is only the result. */
    stands = () => calm || !stage?.state.running
  let setup = null,
    plan = null,
    flying = false

  // ---- The window --------------------------------------------------------------------------------------------------
  const window_ = () => (setup ??= Fl.setup({ done, closed: () => village(), chime: (name) => sound.play(name) }))
  function create(at) {
    if (flying) return
    if (stage?.state.building) stage.finish()
    hide()
    window_().open(at)
    goal.dim = 0.62
    goal.blur = 5
    if (stage) stage.state.lazy = 3
  }
  /** Back to the village, with all its pictures. */
  function village() {
    goal.dim = goal.blur = 0
    if (stage) stage.state.lazy = 0
  }
  /** The whole island, so that one sees how far the news goes. */
  const wide = phone
    ? { at: [2, 0, 1], yaw: -0.42, pitch: 0.46, far: 116, fov: 30, shift: [0, 0.02], blur: 1.2 }
    : { at: [2, 0, 1], yaw: -0.42, pitch: 0.42, far: 94, fov: 30, shift: [0, 0], blur: 1.4 }
  /** The best place to watch: close enough for the jokes, far enough for the cranes. */
  function view(p, yaw = 0.12) {
    const high = p?.work.high ?? 11
    return phone
      ? { at: [9.5, 6.2, -5], far: 78, yaw, pitch: 0.27, fov: 30, shift: [0, 0.06], blur: 3 }
      : { at: [9.5, 4 + Math.min(3.4, high * 0.17), -5], far: 57, yaw, pitch: 0.24, fov: 30, shift: [0, -0.03], blur: 3.4 }
  }
  const ends = (el) => new Promise((ok) => el.finished.then(ok, ok))

  async function done(p, window_, end) {
    plan = p
    flying = true
    hide()
    root.classList.add('busy')
    if (story) story.held = true
    scrollTo({ top: 0, behavior: 'instant' })
    const kind = Fl.works.choose(p.name, p.idea)
    if (!lives() || stands()) {
      await beat(300)
      end()
      village()
      flying = false
      if (lives()) {
        stage.unite(true)
        const project = stage.build({ name: p.name, idea: p.idea, rules: p.rules, now: true, own: true })
        stage.look(view(project), { cut: true })
        stage.state.time = stage.state.timeGoal = 1.7
      }
      return show(kind)
    }
    // The window folds into the folder it was all about …
    const it = h('div.fly', { popover: 'manual' }, folder({ label: p.name }))
    document.body.append(it)
    it.showPopover?.()
    const box = window_.getBoundingClientRect(),
      from = [box.left + box.width / 2, box.top + box.height / 2]
    it.style.left = from[0] + 'px'
    it.style.top = from[1] + 'px'
    const fold = window_.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.42)', opacity: 0.9, offset: 0.7 }, { transform: 'scale(.18)', opacity: 0 }], { duration: 430, easing: 'cubic-bezier(.6,0,.86,.5)', fill: 'forwards' })
    it.animate([{ transform: 'scale(0) rotate(-14deg)', opacity: 0 }, { transform: 'scale(0) rotate(-14deg)', opacity: 0, offset: 0.34 }, { transform: 'scale(1.18) rotate(4deg)', opacity: 1, offset: 0.78 }, { transform: 'none', opacity: 1 }], { duration: 640, easing: 'ease-out' })
    await ends(fold)
    end()
    fold.cancel()
    village()
    // The first project always begins in the field, also when somebody has scrolled past it already.
    if (!stage.state.project?.own) {
      if (stage.state.project) stage.clear()
      stage.reset()
    }
    stage.look(stage.wave.far < 90 ? wide : view(), { seconds: 1.7 })
    stage.state.timeGoal = 1
    stage.state.timeSpeed = 3
    await beat(200)
    // … and the folder flies to its plot.
    const { site } = stage
    const shadow = it.firstChild
    await new Promise((ok) => {
      const began = performance.now(),
        takes = 1000
      requestAnimationFrame(function step(now_) {
        const t = Math.min(1, Math.max(0, now_ - began) / takes),
          e = t * t * (3 - 2 * t),
          to = stage.where([site.x, 2.4, site.z]) ?? [innerWidth / 2, innerHeight / 2],
          x = from[0] + (to[0] - from[0]) * e,
          y = from[1] + (to[1] - from[1]) * e - Math.sin(t * Math.PI) * innerHeight * 0.2
        it.style.left = x + 'px'
        it.style.top = y + 'px'
        shadow.style.transform = `scale(${(1 - 0.76 * e).toFixed(3)}) rotate(${(Math.sin(t * Math.PI) * 26 - e * 360).toFixed(1)}deg)`
        if (t < 1) requestAnimationFrame(step)
        else ok()
      })
    })
    it.remove()
    flying = false
    begin(p)
  }

  // ---- While they build --------------------------------------------------------------------------------------------
  const log = [
    [0, 'read the rules once. That was enough.'],
    [11, 'brought 14 crates and two slices of bread.'],
    [1, 'laid the ground floor.'],
    [4, 'just hatched. Already carries bricks.'],
    [2, 'has the plan. Everybody has the same plan.'],
    [8, 'overslept. It was Monday.'],
    [6, 'found a bug, and named it Peter.'],
    [12, 'says all of this still stands in 2029.'],
    [10, 'was told by a cousin where the ladder is.'],
    [9, 'would like the sign in another font.'],
    [0, 'asked nobody twice.'],
    [14, 'drew the roof before it was there.'],
    [15, 'counts: five crates, seven bricks, five.'],
    [1, 'ran the tests. Then ran after the tests.'],
    [16, 'wants to know when it gets dark.'],
    [2, 'left the campsite cleaner than it was.'],
  ]
  let turn = 0,
    ticker = 0,
    phase = '', // 'news' runs over the island, 'work' is after it
    hasty = false
  const title = hud.querySelector('b'),
    figures = hud.querySelector('.bar span'),
    chips = hud.querySelector('ul'),
    remark = hud.querySelector('p')
  /** On a phone the name of the project needs the room. */
  const laid = (placed, total) => `${number(placed)} of ${number(total)}${phone ? '' : ' bricks'}`
  function begin(p) {
    if (!lives()) return show(Fl.works.choose(p.name, p.idea))
    const { site, sparks, state } = stage
    sparks.burst(site.x, 1.4, site.z, ['#79e2c1', '#d1fe69', '#ffffff'], { count: 110, speed: 15, life: 1.1, glow: 0.7, size: 0.26 })
    state.flash = 0.8
    hasty = false
    hud.style.setProperty('--done', 0)
    hud.hidden = false
    // In the middle of it all: the visitor, right in front of their project.
    stage.pointer.at = null
    stage.pointer.place = [site.x - 1, site.z + 18]
    if (stage.wave.far > 90) return work(p)
    // The news runs from the plot to everybody.
    phase = 'news'
    sound.play('done')
    title.textContent = 'One project. Everybody knows'
    figures.textContent = `0 of ${number(stage.army.size)}`
    chips.replaceChildren(...Fl.places.at.map((place) => h('li', { 'data-id': place.id }, place.name)))
    chips.hidden = false
    remark.replaceChildren(h('span', 'The same rules, tasks and memory for all of them.'))
    stage.unite()
  }
  function work(p) {
    phase = 'work'
    chips.hidden = true
    const project = stage.build({ name: p.name, idea: p.idea, rules: p.rules, own: true })
    const { state } = stage
    stage.look(view(project, -0.34), { seconds: hasty ? 0.6 : 2 })
    setTimeout(() => state.project === project && !project.done && story.held && stage.look(view(project), { seconds: 7.4 }), 2050)
    sound.play('work')
    title.textContent = `Building ${p.name}`
    figures.textContent = laid(0, project.total)
    hud.style.setProperty('--done', 0)
    const say = () => {
      const [sign, text] = log[turn++ % log.length]
      remark.replaceChildren(Fl.signs.canvasOf(S[sign], 40), h('span', h('b', S[sign].name), ' ' + text))
    }
    say()
    clearInterval(ticker)
    ticker = setInterval(say, 1900)
    if (hasty) setTimeout(() => stage.finish(), 700)
  }
  hud.querySelector('button').onclick = () => {
    if (phase === 'work') return stage.finish()
    hasty = true
    stage.unite(true)
  }
  stage?.on('united', () => {
    if (phase !== 'news') return
    const mine = plan
    setTimeout(() => {
      if (phase !== 'news' || plan !== mine || hud.hidden) return
      for (const place of Fl.places.at) stage.talk.drop('place-' + place.id)
      work(plan)
    }, hasty ? 0 : 900)
  })
  let bricks = 0,
    told = 0
  stage?.on('progress', ({ part, placed, total, project }) => {
    if (project.name !== plan?.name || hud.hidden) return
    hud.style.setProperty('--done', Math.round(part * 100))
    figures.textContent = laid(placed, total)
    if (placed > bricks) sound.brick()
    bricks = placed
  })
  stage?.on('done', (project) => {
    clearInterval(ticker)
    if (!plan || project.name !== plan.name || hud.hidden) return
    phase = ''
    hud.hidden = true
    bricks = 0
    sound.play('done')
    // First the party, then the questions.
    setTimeout(() => story.held && stage.state.project === project && show(project.type), phone ? 3400 : 2700)
  })
  stage?.on('tired', () => {
    if (hud.hidden) return
    hide()
    show(Fl.works.choose(plan.name, plan.idea))
  })
  stage?.on('frame', ({ dt }) => {
    const s = stage.state
    for (const k of ['dim', 'blur']) s[k] = Math.abs(goal[k] - s[k]) < 0.004 ? goal[k] : Fl.math.ease(s[k], goal[k], 5, dt)
    if (phase !== 'news' || hud.hidden) return
    // How many know it by now, and which places are there.
    let know = 0
    for (const b of stage.army.list) if (b.knows) know++
    hud.style.setProperty('--done', Math.round((know / stage.army.size) * 100))
    if (know !== told) figures.textContent = `${number(Math.min(know, stage.army.size))} of ${number(stage.army.size)}`
    if (know > told) sound.brick()
    told = know
    for (const place of Fl.places.at) {
      const chip = chips.querySelector(`[data-id="${place.id}"]`)
      if (place.up < 0.55 || chip.dataset.on) continue
      chip.dataset.on = '1'
      sound.play('hop')
      stage.talk.label('place-' + place.id, [place.x, place.high + 0.6, place.z], place.name, { cls: 'place' })
    }
  })

  // ---- When it stands ----------------------------------------------------------------------------------------------
  const questions = {
    'Ask before you delete anything': 'May I delete this?',
    'Write a failing test before the fix': 'There is a bug. What first?',
    'Use pnpm for test commands': 'How do I run the tests?',
    'Phones come first': 'Which screen comes first?',
    'Plain words, no buzzwords': 'How do we write?',
    'Install packages with pnpm': 'npm or pnpm?',
    'We release on Tuesday': 'When do we release?',
    'Ask before you add a package': 'May I add a package?',
  }
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)
  function show(kind) {
    ready.querySelector('h2').textContent = `${plan.name} is ready`
    const said = ready.querySelector('.said'),
      chips = ready.querySelector('.chips'),
      acts = ready.querySelector('.acts')
    said.textContent = ''
    const list = [
      plan.idea && ['What are we building?', cut(plan.idea, 90)],
      ...plan.rules.filter((r) => !/^(Skill|MCP)/.test(r)).slice(-3).map((r) => [questions[r] ?? (r.length < 24 ? `“${r}”, right?` : 'What always counts?'), r]),
      plan.rules.some((r) => /^Skill/.test(r)) && ['Who can write release notes?', 'Me. I have the skill.'],
    ].filter(Boolean)
    if (!list.length) list.push(['Who are you working for?', `For you. And for ${plan.name}.`])
    list.push(['Who is the boss?', 'You are.'])
    chips.replaceChildren(
      ...list.slice(0, 4).map(([q, a]) =>
        h('button', { type: 'button', 'aria-pressed': 'false', onclick: (e) => {
          chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)))
          ask(a)
          said.replaceChildren(h('b', `${S.length} of ${S.length}: `), a)
        } }, q),
      ),
    )
    const play = Fl.play[kind.id]
    acts.replaceChildren(
      ...[
        play && h('button.main', { type: 'button', onclick: () => attempt(play) }, 'Try it'),
        kind.id === 'rocket' && lives() && !stands() && h('button.main', { type: 'button', onclick: launch }, 'Launch it'),
        h('button', { type: 'button', class: play || kind.id === 'rocket' ? null : 'main', onclick: tour }, 'Show me around'),
        h('button', { type: 'button', onclick: () => create() }, 'Build another'),
      ].filter(Boolean),
    )
    ready.hidden = false
    // The project moves aside, so that the card does not cover it.
    if (lives()) stage.look({ ...view(stage.state.project), shift: phone ? [0, 0.34] : [-0.27, 0] }, { seconds: 1.4 })
  }
  /** Bits of many harnesses, one answer. */
  function ask(text) {
    if (!lives()) return
    const { talk, army, flag, state } = stage
    talk.hush()
    const free = army.squads.filter((s) => !s.islet).sort(() => Math.random() - 0.5),
      said = new Set()
    let n = 0
    for (const { bearer: b } of free) {
      if (n >= (phone ? 4 : 9)) break
      if (said.has(b.sign) || !talk.say(() => stage.head(b, 1), text, { sign: b.sign, cls: 'good', ms: 4200 })) continue
      said.add(b.sign)
      b.hop = 1
      n++
    }
    army.cheer(flag.x, flag.z, state.seconds)
    sound.play('good')
  }
  function launch() {
    const p = stage.state.project
    if (!p) return
    p.lift = stage.state.seconds + 0.2
    ready.hidden = true
    stage.look({ ...view(p), at: [9.5, 11, -5], far: phone ? 98 : 76 }, { seconds: 1.6 })
    sound.play('work')
    setTimeout(() => {
      if (!story.held) return
      stage.look({ ...view(p), shift: phone ? [0, 0.34] : [-0.27, 0] }, { seconds: 2 })
      ready.hidden = false
    }, 7400)
  }
  let stopPlay = null
  function attempt({ title, hint, rule, render }) {
    dialog.querySelector('h2').textContent = title
    dialog.querySelector('p').textContent = hint
    dialog.showModal()
    stopPlay = render(dialog.querySelector('.out'), rule)
    if (stage) stage.state.lazy = 3
  }
  dialog.querySelector('.x').onclick = () => dialog.close()
  dialog.onclick = (e) => e.target === dialog && dialog.close()
  dialog.addEventListener('close', () => {
    stopPlay?.()
    stopPlay = null
    dialog.querySelector('.out').replaceChildren()
    village()
  })

  // ---- On with the page ----------------------------------------------------------------------------------------------
  function hide() {
    ready.hidden = true
    hud.hidden = true
    phase = ''
    clearInterval(ticker)
    for (const place of Fl.places.at) stage?.talk.drop('place-' + place.id)
  }
  /** The visitor goes on. The project stays, and if it is not done yet the Bits go on alone. */
  function release() {
    if (flying) return
    hide()
    root.classList.remove('busy')
    if (story) story.held = false
    if (!plan || !lives()) return
    // Whoever does not wait gets the project all the same.
    if (stage.state.project?.name !== plan.name) {
      stage.unite(true)
      stage.build({ name: plan.name, idea: plan.idea, rules: plan.rules, own: true, seconds: 5 })
    }
    lead.done(plan.name)
    Fl.page.panel.call(plan.name)
  }
  function tour() {
    release()
    story?.pass(2600)
    $('#see').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }
  ready.querySelector('.x').onclick = release
  addEventListener(
    'scroll',
    () => {
      if (root.classList.contains('busy') && !flying && scrollY > innerHeight * 0.3) release()
    },
    { passive: true },
  )
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !ready.hidden && !document.querySelector('dialog[open]')) release()
  })
  return {
    create,
    copies: () => window_().copies(),
    release,
    ask,
    get busy() {
      return flying || root.classList.contains('busy')
    },
  }
}
