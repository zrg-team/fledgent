/**
 * From the simulated window into the star system. The project folder flies to the middle and becomes the sun around
 * which everything turns. From then on the visitor has a ship at the pointer, and every planet that they click has its
 * problems solved.
 */
Fl.flight = ({ stage, story, phone, calm, guide }) => {
  const { h, folder, beat } = Fl.ui
  const $ = (s) => document.querySelector(s)
  const root = document.documentElement,
    sound = Fl.sound,
    S = Fl.signs.all,
    stops = Fl.planets.list
  const hud = $('#hud'),
    card = $('#solved'),
    ready = $('#ready'),
    dialog = $('#try')
  const goal = { dim: 0, blur: 0 }
  /** Without a star system the page goes the same way, only straight to the result. */
  const lives = () => !!stage && !stage.state.tired,
    /** Somebody has stopped it, or does not want any movement. Then there is only the result. */
    stands = () => calm || !stage?.state.running
  const ALL = stops.length,
    NUMBER = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][ALL]
  let setup = null,
    plan = null, // the project of the visitor
    leaving = false, // the folder is on its way
    lifting = false, // the rocket is on its round, and everybody only watches
    first = null, // the planet for which they wanted a project
    at = null, // where they are, or nothing for the whole system
    mine = 0 // goes up when something else begins, so that what was planned before does not happen any more
  const later = (ms, fn) => {
    const now = mine
    setTimeout(() => now === mine && fn(), ms)
  }
  const busy = () => root.classList.contains('busy')
  const solved = (i) => (lives() ? stage.planets[i]?.solved : stops[i].solved)
  const count = () => stops.filter((p) => solved(p.i)).length

  // ---- The window --------------------------------------------------------------------------------------------------
  const window_ = () => (setup ??= Fl.setup({ done, closed: () => sky(), chime: (name) => sound.play(name) }))
  function create(next = null) {
    if (leaving) return
    first = next
    window_().open(next == null ? undefined : 'preview')
    goal.dim = 0.62
    goal.blur = 5
    if (stage) stage.state.lazy = 3
  }
  /** Back to the sky, with all its pictures. */
  function sky() {
    goal.dim = goal.blur = 0
    if (stage) stage.state.lazy = 0
  }
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t),
    short = (name) => cut(name, 26)
  const ends = (el) => new Promise((ok) => el.finished.then(ok, ok))

  async function done(p, window_, end, preview) {
    plan = p
    leaving = true
    begin()
    Fl.planets.own(short(p.name), preview)
    // Keep the visitor’s own goal and choices on the page after the demo.
    const rule = p.rules.find((r) => !/^(Skill|MCP)/.test(r))
    const examples = [
      ['Your goal', p.idea || 'Give your team its first task and decide what a good result looks like.'],
      ['Your team', 'Assign the work, review changes and see which agents need a decision from you.'],
      ['Next task', rule ? `Your next agent starts with your rule “${cut(rule, 66)}”.` : 'Turn a correction into a project rule. The next agent can follow it from the start.'],
    ]
    document.querySelectorAll('#center .progress-story > div').forEach((el, i) => {
      el.querySelector('b').textContent = short(p.name) + ' · ' + examples[i][0]
      el.querySelector('p').textContent = cut(examples[i][1], 99)
    })
    $('#center .journey button:last-child').click()
    if (preview || !lives() || stands()) {
      if (!preview) await beat(300)
      end()
      sky()
      leaving = false
      if (lives()) {
        stage.reset()
        light(true)
      } else stops.forEach((s) => Fl.planets.mark(s.i, false))
      return first == null ? board(true) : fly(first, preview)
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
    // Every project begins with all of its problems.
    stage.talk.hush()
    stage.reset()
    await ends(fold)
    end()
    fold.cancel()
    sky()
    stage.look(story.shots.wide, { seconds: 1.7 })
    await beat(200)
    // … and the folder flies to the middle of everything.
    const shadow = it.firstChild
    await new Promise((ok) => {
      const began = performance.now(),
        takes = 1050
      requestAnimationFrame(function step(now) {
        const t = Math.min(1, Math.max(0, now - began) / takes),
          e = t * t * (3 - 2 * t),
          to = stage.where([0, 0, 0]) ?? [innerWidth / 2, innerHeight / 2],
          x = from[0] + (to[0] - from[0]) * e,
          y = from[1] + (to[1] - from[1]) * e - Math.sin(t * Math.PI) * innerHeight * 0.22
        it.style.left = x + 'px'
        it.style.top = y + 'px'
        shadow.style.transform = `scale(${(1 - 0.8 * e).toFixed(3)}) rotate(${(Math.sin(t * Math.PI) * 26 - e * 360).toFixed(1)}deg)`
        if (t < 1) requestAnimationFrame(step)
        else ok()
      })
    })
    it.remove()
    leaving = false
    light()
    sound.play('done')
    // The star needs a moment for itself. Then the ship comes.
    later(1500, () => (first == null ? board(true) : fly(first)))
  }
  const light = (now) => stage.ignite({ name: plan.name, idea: plan.idea, rules: plan.rules, own: true }, { now })

  // ---- The whole system ----------------------------------------------------------------------------------------------
  const title = hud.querySelector('b'),
    figures = hud.querySelector('.bar span'),
    action = hud.querySelector('.bar button'),
    chips = hud.querySelector('ul')
  for (const p of stops) {
    p.chip = h('button', { type: 'button', style: `--c:${p.color}`, onclick: () => fly(p.i) }, p.name)
    chips.append(h('li', p.chip))
  }
  const touch = matchMedia('(hover: none)').matches
  function tell() {
    guide()
    const n = count()
    title.textContent = n === ALL ? `All ${NUMBER} are solved` : at === ALL ? 'It grows with every planet' : at != null ? stops[at].name : n ? 'And now the next one' : touch || !lives() ? 'Tap a planet to solve it' : 'Your ship is here. Click a planet'
    figures.textContent = `${n} of ${ALL}`
    action.textContent = n === ALL ? 'See your project' : 'Solve all'
    action.classList.toggle('call', n === ALL)
    for (const p of stops) {
      p.chip.classList.toggle('solved', !!solved(p.i))
      p.i === at ? p.chip.setAttribute('aria-current', 'true') : p.chip.removeAttribute('aria-current')
    }
  }
  action.onclick = () => (count() === ALL ? finale() : all())
  /** All planets, and the visitor chooses. */
  function board(news) {
    mine++
    at = null
    lifting = false
    card.hidden = ready.hidden = true
    root.classList.remove('carded')
    hud.hidden = false
    tell()
    if (!lives()) return
    stage.talk.hush()
    stage.ship.drop()
    if (!news) stage.look(story.shots.wide, { seconds: 1.4 })
    else if (stands()) stage.look(story.shots.wide, { cut: true })
  }

  // ---- One planet ----------------------------------------------------------------------------------------------------
  /** From close by, with room for the card beside it. */
  function near(i) {
    const v = story.views[i]
    return { on: i, at: [0, 7.4 + (v.up ?? 0), 0], aside: v.aside, pitch: v.pitch + 0.02, far: story.tall ? 82 : 68, shift: story.tall ? [0, 0.42] : [-0.3, -0.08], blur: 0.9 }
  }
  /** The ship leaves the pointer, and its light brings order. `then` is called when it is there. */
  function send(i, more = {}) {
    const p = stage.planets[i],
      side = p.face + 0.5
    stage.ship.state.goal = 1
    stage.ship.send(
      () => stage.there(p, [Math.sin(side) * 15, 16.5, Math.cos(side) * 15]),
      () => stage.there(p, p.heart),
      {
        seconds: 1.5, shines: 1.5, size: p.size, ...more,
        arrive() {
          stage.solve(i)
          sound.play('work')
          more.arrive?.()
        },
      },
    )
  }
  function fly(i, instant = false) {
    if (leaving) return
    if (busy()) mine++
    else begin()
    at = i
    card.hidden = ready.hidden = true
    root.classList.remove('carded')
    hud.hidden = false
    if (!lives()) Fl.planets.mark(i, true)
    else if (instant || stands()) {
      stage.look(near(i), { cut: true })
      stage.solve(i, true)
    } else {
      stage.talk.hush()
      stage.look(near(i), { seconds: 1.7, wide: 0.8 })
      if (!solved(i)) {
        sound.play('fly')
        send(i, { arrive: () => later(900, () => show(i)) })
        return tell()
      }
      stage.ship.drop()
      later(1100, () => show(i))
      return tell()
    }
    tell()
    show(i)
  }
  const button = (text, onclick, main) => h('button', { type: 'button', class: main ? 'main' : null, onclick }, text)
  /** What is different on this planet from now on. */
  function show(i) {
    const p = stops[i],
      left = stops.map((_, k) => (i + k) % ALL).filter((k) => k !== i && !solved(k))
    tell()
    card.querySelector('.eyebrow').textContent = `Fledgent helps ${short(plan.name)}`
    card.querySelector('h2').textContent = p.heading[1]
    card.querySelector('ul').replaceChildren(...p.answers.map((text, k) => h('li', { style: `--i:${k}` }, text)))
    card.querySelector('.acts').replaceChildren(
      left.length ? button('Next planet', () => fly(left[0]), true) : button('See your project', finale, true),
      ...(left.length ? [button('Skip to end', all)] : []),
    )
    card.hidden = false
    card.scrollTop = 0
    card.querySelector('h2').tabIndex = -1
    card.querySelector('h2').focus({ preventScroll: true })
    root.classList.add('carded')
    guide()
    if (lives() && !stands()) story.praise(i)
  }
  card.querySelector('.x').onclick = () => board()

  /** One wide view, with the outcome of every fix left on screen. */
  function all() {
    begin()
    if (lives()) {
      stage.ship.drop()
      stage.talk.hush()
      stage.solveAll()
      stage.look({ ...story.shots.wide, shift: story.tall ? [0, 0.4] : [-0.32, 0.02] }, stands() ? { cut: true } : { seconds: 0.7 })
    }
    for (const p of stops) Fl.planets.mark(p.i, true)
    sound.play('done')
    ask(Fl.works.choose(plan.name, plan.idea), true)
  }

  /** To the world of the project: when everything is solved it is ready, and before that one sees how far it is. */
  function visit() {
    if (leaving || !plan || !lives()) return
    if (count() === ALL) return finale()
    if (busy()) mine++
    else begin()
    at = ALL
    card.hidden = ready.hidden = true
    root.classList.remove('carded')
    hud.hidden = false
    stage.talk.hush()
    stage.ship.drop()
    stage.look(view({ shift: [0, story.tall ? 0.12 : 0.04], far: story.tall ? 120 : 92 }), stands() ? { cut: true } : { seconds: 1.6, wide: 0.5 })
    tell()
    later(stands() ? 0 : 1700, () => stage.say(ALL, 0, count() ? 'One more part, please!' : 'We are ready. Send us something!', { force: true, ms: 3800 }))
  }

  // ---- In a chapter ----------------------------------------------------------------------------------------------------
  /** The visitor reads about this planet and wants to see it solved, right here. */
  function solve(i) {
    if (!plan) return create(i)
    if (!lives()) return Fl.planets.mark(i, true)
    if (solved(i)) return
    if (stands()) return stage.solve(i, true)
    sound.play('fly')
    send(i)
  }
  stage?.on('solved', (p) => {
    if (!plan || !p.solved) return
    if (!hud.hidden) tell()
    if (!busy() && story.now?.planet === p.i) story.praise(p.i)
  })
  stage?.on('counted', () => {
    if (!plan || count() < ALL) return
    if (!busy()) {
      // Somewhere on the page: nobody is taken away from what they read.
      at = null
      hud.hidden = false
      hud.classList.add('short')
      tell()
    } else if (at == null && stage.planets.every((p) => p.counted)) later(900, finale)
  })
  stage?.on('tired', () => {
    if (busy()) board(true)
  })
  /** The ship never waits behind the row of planets, also not while the pointer is there. */
  let bar = null,
    measured = -1
  function seat({ pointer, seconds }) {
    if (hud.hidden || (pointer && pointer[1] < innerHeight / 2)) return null
    if (seconds - measured > 0.25) {
      bar = hud.getBoundingClientRect()
      measured = seconds
    }
    const [x, y] = pointer ?? [innerWidth * 0.66, innerHeight * 0.74],
      over = bar.width && x > bar.left - 60 && x < bar.right + 60
    return over ? [x, Math.min(y, bar.top - innerHeight * 0.055 - 46)] : null
  }
  stage?.on('frame', ({ dt }) => {
    const s = stage.state
    s.seat = seat(s)
    for (const k of ['dim', 'blur']) s[k] = Math.abs(goal[k] - s[k]) < 0.004 ? goal[k] : Fl.math.ease(s[k], goal[k], 5, dt)
    // The ship is there as long as there is a project, except where one reads or looks at the desk.
    const at_ = story.now
    stage.ship.state.goal = plan && !calm && stage.center.state.lit > 0.9 && (busy() ? ready.hidden && !lifting : (!touch && !!stage.state.pointer && (at_?.planet != null || at_?.id === 'top')) || !!stage.ship.state.task) ? 1 : 0
    root.classList.toggle('ship', stage.ship.state.goal === 1 && !touch)
  })

  // ---- When all of it is done ---------------------------------------------------------------------------------------------
  /** The project from close by, aside from the card. */
  const view = (more) => ({ on: stage.OWN, at: [0, 12.6, 0], aside: story.behind, pitch: 0.16, far: story.tall ? 104 : 78, shift: story.tall ? [0, 0.3] : [-0.28, 0], blur: 1, ...more })
  function finale() {
    begin()
    const kind = Fl.works.choose(plan.name, plan.idea)
    if (!lives() || stands()) {
      if (lives()) stage.look(view(), { cut: true })
      return ask(kind)
    }
    stage.talk.hush()
    stage.look(view({ shift: [0, story.tall ? 0.1 : -0.04], far: story.tall ? 120 : 92 }), { seconds: 2, wide: 0.6 })
    const wait = () => {
      if (!stage.project.now?.done) return later(120, wait)
      stage.party(phone ? 7 : 11)
      sound.play('done')
      later(phone ? 2600 : 2300, () => {
        stage.look(view(), { seconds: 1.5 })
        ask(kind)
      })
    }
    later(900, wait)
  }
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
  function ask(kind, recap = false) {
    const fixes = ready.querySelector('.fixes')
    fixes.hidden = !recap
    ready.classList.toggle('recap', recap)
    const victory = ready.querySelector('.victory')
    victory.hidden = !recap
    if (recap) {
      const crew = victory.querySelector('.crew')
      if (!crew.childElementCount) {
        for (const bit of Fl.team.slice(0, 3)) crew.append(Fl.bits.face(h('canvas'), bit, 3))
      }
      victory.querySelector('strong').textContent = `${count()} of ${ALL} solved`
    }
    if (recap) fixes.replaceChildren(...stops.map((p) =>
      h('li', { style: `--i:${p.i};--c:${p.color}` }, h('b', p.name), h('span', p.fix)),
    ))
    ready.querySelector('h2').textContent = `${plan.name} is ready`
    const said = ready.querySelector('.said'),
      asks = ready.querySelector('.chips')
    said.textContent = ''
    const list = [
      plan.idea && ['What are we building?', cut(plan.idea, 90)],
      ...plan.rules.filter((r) => !/^(Skill|MCP)/.test(r)).slice(-3).map((r) => [questions[r] ?? (r.length < 24 ? `“${r}”, right?` : 'What always counts?'), r]),
      plan.rules.some((r) => /^Skill/.test(r)) && ['Who can write release notes?', 'Me. I have the skill.'],
    ].filter(Boolean)
    if (!list.length) list.push(['Who are you working for?', `For you. And for ${plan.name}.`])
    list.push(['Who is the boss?', 'You are.'])
    asks.replaceChildren(
      ...list.slice(0, 4).map(([q, a]) =>
        h('button', { type: 'button', 'aria-pressed': 'false', onclick: (e) => {
          asks.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)))
          said.replaceChildren(h('b', `All ${NUMBER} planets: `), a)
          sound.play('good')
          if (!lives()) return
          // Far enough away that one sees every one of them.
          stage.look({ ...story.shots.wide, shift: story.tall ? [0, 0.36] : [-0.3, 0.02] }, stands() ? { cut: true } : { seconds: 1.3 })
          later(stands() ? 0 : 700, () => story.chorus(a))
        } }, q),
      ),
    )
    const play = Fl.play[kind.id],
      rocket = kind.id === 'rocket' && lives() && !stands()
    ready.querySelector('.acts').replaceChildren(
      ...[
        play && button('Try it', () => attempt(play), true),
        rocket && button('Launch it', launch, true),
        button('Why try Fledgent?', tour, !play && !rocket),
        button('Build another', () => create()),
      ].filter(Boolean),
    )
    ready.hidden = false
    // Keep the primary action in view on short screens. Questions remain available.
    const details = ready.querySelector('.team-questions')
    details.open = true
    if (recap && ready.scrollHeight > ready.clientHeight) details.open = false
    ready.scrollTop = 0
    guide()
    ready.querySelector('h2').tabIndex = -1
    ready.querySelector('h2').focus({ preventScroll: true })
  }
  function launch() {
    if (!stage.project.now) return
    stage.project.state.lift = stage.state.seconds + 0.2
    lifting = ready.hidden = true
    guide()
    stage.look(view({ at: [0, 20, 0], far: story.tall ? 150 : 112, shift: [0, 0] }), { seconds: 1.6 })
    sound.play('fly')
    later(7300, () => {
      stage.look(view(), { seconds: 2 })
      lifting = ready.hidden = false
      guide()
    })
  }
  const example = dialog.querySelector('.try-page')
  Fl.ui.scrollHint(example)
  let stopPlay = null
  function attempt({ title, hint, rule, render }) {
    dialog.querySelector('h2').textContent = title
    dialog.querySelector('p').textContent = hint
    dialog.showModal()
    example.scrollTop = 0
    stopPlay = render(dialog.querySelector('.out'), rule)
    if (stage) stage.state.lazy = 3
  }
  dialog.querySelector('.x').onclick = () => dialog.close()
  dialog.onclick = (e) => e.target === dialog && dialog.close()
  dialog.addEventListener('close', () => {
    stopPlay?.()
    stopPlay = null
    dialog.querySelector('.out').replaceChildren()
    sky()
  })

  // ---- On with the page ----------------------------------------------------------------------------------------------
  /** From now on the whole window belongs to the flight, and the words of the page are gone. */
  function begin() {
    mine++
    at = null
    hide()
    root.classList.add('busy')
    guide()
    if (story) story.held = true
    scrollTo({ top: 0, behavior: 'instant' })
  }
  function hide() {
    ready.hidden = card.hidden = hud.hidden = true
    lifting = false
    hud.classList.remove('short')
    root.classList.remove('carded')
  }
  /** The visitor goes on. The project stays, and what is not solved yet can be solved on the way. */
  function release() {
    if (leaving) return
    mine++
    hide()
    at = null
    root.classList.remove('busy')
    if (story) story.held = false
    guide()
  }
  function tour() {
    release()
    if (story) story.go('see')
    else $('#see').scrollIntoView({ behavior: 'instant' })
  }
  ready.querySelector('.x').onclick = release
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !busy() || document.querySelector('dialog[open]')) return
    if (at != null) board()
    else release()
  })
  return {
    create, fly, solve, board, release, finale, visit,
    copies: () => window_().copies(),
    get busy() {
      return leaving || busy()
    },
    /** Scrolling continues the story without sending the ship or solving another planet. */
    get next() {
      if (leaving || lifting) return null
      if (!ready.hidden) return 'see'
      if (hud.hidden) return null
      if (at != null && at < ALL) return stops[at + 1]?.id ?? 'center'
      return stops.find((p) => !solved(p.i))?.id ?? 'center'
    },
    /** Whether the whole system is there to choose from. */
    get chooses() {
      return busy() && at == null && ready.hidden && !lifting
    },
    get own() {
      return !!plan
    },
    /** The name of the visitor's project, as it fits below its world. */
    get name() {
      return plan && short(plan.name)
    },
  }
}
