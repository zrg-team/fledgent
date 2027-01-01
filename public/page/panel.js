/**
 * The small window of the chapter "One window". It shows the solar system the way the app shows a project: its tasks, who
 * is running, what everybody remembers, what they can do and which servers they have. Whatever one does in it happens in
 * the system.
 */
Fl.panel = ({ stage, story, phone }) => {
  const { h } = Fl.ui
  const S = Fl.signs.all,
    sound = Fl.sound,
    box = document.querySelector('#panel'),
    /** Without a star system the window still works, only nobody runs. */
    lives = () => !!stage && !stage.state.tired
  const sign = (i, size = 44) => Fl.signs.canvasOf(S[i], size)
  const wait = (ms, fn) => setTimeout(fn, ms)
  /** The number of a planet. */
  const on = (id) => Fl.planets.list.findIndex((p) => p.id === id)

  // ---- The star system -----------------------------------------------------------------------------------------------
  /** One planet from close by, beside the window. */
  const near = (i) => {
    const v = story.views[i]
    return { on: i, at: [0, 7.4 + (v.up ?? 0), 0], aside: v.aside, pitch: v.pitch + 0.03, far: story.tall ? 80 : 70, shift: story.tall ? [0, 0.4] : [-0.33, -0.08], blur: 0.9 }
  }
  let back = 0
  /** The whole system for some seconds, because something happens there. */
  function peek(ms) {
    clearTimeout(back)
    story.see(null)
    back = wait(ms, () => places[view] != null && story.see(near(places[view])))
  }
  /** Somebody with this sign on this planet, or on any other. */
  function say(i, text, { on, ...more } = {}) {
    if (!lives()) return
    for (const p of on != null ? [stage.planets[on]] : [...stage.planets].sort(() => Math.random() - 0.5)) {
      const b = p.people.bits.find((b) => b.sign === i)
      if (b && stage.say(p.i, p.people.bits.indexOf(b), text, { ms: 2800, ...more })) return
    }
  }

  // ---- Tasks -------------------------------------------------------------------------------------------------------
  const LANES = ['To do', 'In progress', 'Done']
  const tasks = [
    { text: 'Throw a party', back: 'Another party', at: 0, run: () => stage.party(10), says: ['Cake is a dependency.', 'Again? Again!'] },
    { text: 'Call the comet', back: 'One more comet', at: 0, run: () => stage.space.call(stage.state.seconds), says: ['It is on its way.', 'It said: fine, once more.'] },
    { text: 'Launch the rocket', back: 'Launch it again', at: 0, run: () => stage.planets[on('credits')].scene.launch(stage.state.seconds), says: ['Three, two, one …', 'It knows the way by now.'] },
    { text: 'Water the garden', at: 1, sign: 2, run: () => stage.planets[on('grow')].people.bits.forEach((b) => (b.hop = 1)) },
    { text: 'Close the bridge', at: 2, sign: 1 },
  ]
  const lanes = LANES.map((name) => {
      const count = h('small'),
        el = h('div.lane', h('h3', name, count))
      return { el, count }
    }),
    board = h('div.lanes', lanes.map((l) => l.el))
  for (const t of tasks) t.el = h('button.card', { type: 'button', onclick: () => start(t) })
  let hands = 0
  /** Every card stays the same element, wherever it goes. So nobody clicks into the void when one moves. */
  function draw() {
    const was = tasks.map((t) => t.el.getBoundingClientRect())
    for (const t of tasks) {
      const lane = lanes[t.at].el
      // What was finished last is on top.
      if (t.lane !== lane) lane.insertBefore(t.el, t.at === 2 ? lane.children[1] : null)
      t.lane = lane
      t.el.dataset.lane = t.at
      t.el.disabled = t.at > 0
      const look = t.text + t.sign
      if (t.look !== look) t.el.replaceChildren(h('span', t.text), ...(t.at ? [sign(t.sign)] : []))
      t.look = look
    }
    for (const l of lanes) l.count.textContent = String(l.el.children.length - 1)
    tasks.forEach((t, i) => {
      const a = was[i],
        b = t.el.getBoundingClientRect()
      if (a.width && b.width && (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1))
        t.el.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) rotate(-3deg)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 420, easing: 'cubic-bezier(.22,.9,.26,1)' })
    })
  }
  function start(t) {
    // The next one takes it, whichever harness that is.
    t.sign = hands++ % 3
    t.at = 1
    draw()
    sound.play('hop')
    say(t.sign, 'On it.')
    wait(700, () => lives() && peek(5600))
    wait(1200, () => {
      if (lives()) t.run()
      sound.play('work')
    })
    wait(2000, () => say(t.sign, t.says[t.turned ? 1 : 0], { ms: 3200 }))
    wait(3000, () => finish(t))
  }
  function finish(t) {
    t.at = 2
    draw()
    sound.play('good')
    if (!t.back) return
    // After a while one can have it the other way round.
    wait(4600, () => {
      t.turned = !t.turned
      ;[t.text, t.back] = [t.back, t.text]
      t.at = 0
      t.sign = undefined
      draw()
    })
  }
  draw()
  // One of them was started before the visitor came. It gets ready while they look.
  let looked = 0
  stage?.on('frame', ({ dt }) => {
    if (looked < 0 || document.documentElement.dataset.at !== 'see') return
    looked += dt
    if (looked < 5) return
    looked = -1
    tasks[3].run()
    finish(tasks[3])
  })

  // ---- Running -----------------------------------------------------------------------------------------------------
  const runs = [
    { sign: 0, on: on('sync'), text: 'Builds the second half of the bridge', from: 252 },
    { sign: 2, on: on('credits'), text: 'Checks the rocket. Then checks it again', from: 723 },
    { sign: 1, on: on('tasks'), text: 'Sorts the cards on the board', from: 95 },
    { sign: 0, on: on('grow'), text: 'Tells the garden what it has learned', from: 5025 },
  ]
  const clock = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' : '') + String(Math.floor(s / 60) % 60) + ':' + String(Math.floor(s) % 60).padStart(2, '0')
  const colors = [
    ['Blue', '#62a8ff', 'blue', 'Blue it is. Very cool, and very hot.'],
    ['Violet', '#b77aff', 'violet', 'Very royal.'],
    ['Gold', '#ffb45c', 'gold', 'Back to gold. A classic.'],
  ]
  const asked = h('p', h('b', 'Codex'), h('span', 'Which color should your sun have?'))
  const running = h(
    'div.rows.running',
    h(
      'div.row.asks',
      sign(1),
      asked,
      h('div.choices', { role: 'group', 'aria-label': 'Color of your sun' }, colors.map(([name, hex, tone, answer]) =>
        h('button', { type: 'button', style: `--c:${hex}`, onclick: () => {
          asked.lastChild.textContent = `${answer} Or rather another one?`
          sound.play('good')
          if (!lives()) return
          peek(5200)
          stage.tone(tone)
          say(1, answer, { cls: 'good' })
        } }, h('i', { 'aria-hidden': 'true' }), name),
      )),
    ),
    runs.map((r) =>
      h('button.row', { type: 'button', onclick: () => {
        sound.play('hop')
        if (!lives()) return
        clearTimeout(back)
        story.see(near(r.on))
        wait(900, () => say(r.sign, 'Here!', { on: r.on, force: true }))
      } }, sign(r.sign), h('p', h('b', S[r.sign].name), h('span', r.text)), (r.time = h('time', clock(r.from)))),
    ),
  )
  let seconds = 0
  setInterval(() => {
    seconds++
    if (view === 'running' && !document.hidden) for (const r of runs) r.time.textContent = clock(r.from + seconds)
  }, 1000)

  // ---- Memory ------------------------------------------------------------------------------------------------------
  const notes = [
    ['The bridge holds 40 Bits. Not 41.', 0],
    ['The port is 3000. It was always 3000.', 2],
    ['Fridays are for bread, not for releases.', 1],
  ]
  const memory = h(
    'div.rows',
    notes.map(([text, i]) =>
      h('button.row', { type: 'button', onclick: () => {
        sound.play('good')
        if (!lives()) return
        peek(5200)
        wait(700, () => story.chorus(text))
      } }, sign(i), h('p', h('b', text), h('span', `Written down by ${S[i].name}. Everybody knows it.`)), h('em', 'Ask them')),
    ),
  )

  // ---- Skills ------------------------------------------------------------------------------------------------------
  const skills = [
    { name: 'Build bridges', stage: 2 },
    { name: 'Make coffee', stage: 0, without: 4, with: 9, says: 'I can make coffee now.' },
    { name: 'Land a rocket', stage: 0, without: 1, with: 8, says: 'We can land it now.' },
  ]
  /** One row. It is made anew when something happens to it, and the others stay as they are. */
  function row(s) {
    const more =
      s.stage === 2
        ? h('em.good', 'Published')
        : s.stage === 0
          ? h('button.go', { type: 'button', onclick: () => test(s) }, 'Test it')
          : s.tested
            ? h('button.go', { type: 'button', onclick: () => publish(s) }, 'Publish')
            : h('em', 'Testing')
    const text = s.stage === 2 ? 'Everybody can do it.' : s.stage === 0 ? 'A draft. It does not count yet.' : s.tested ? `${s.with} of 10 right with it, ${s.without} without.` : 'Ten questions, with it and without it'
    const el = h('div.row', { 'data-stage': s.stage, tabindex: '-1' }, h('i.fruit', { 'aria-hidden': 'true' }), h('p', h('b', s.name), h('span', text), s.stage === 1 && !s.tested && h('u', { 'aria-hidden': 'true' })), more)
    // Whoever uses the keyboard goes on where they were, also while it is being tested.
    const here = s.el?.contains(document.activeElement)
    s.el?.replaceWith(el)
    s.el = el
    if (here) (el.querySelector('button') ?? el).focus({ preventScroll: true })
    return el
  }
  const learned = h('div.rows', skills.map(row))
  function test(s) {
    s.stage = 1
    row(s)
    sound.play('work')
    wait(1900, () => {
      s.tested = true
      row(s)
      sound.play('hop')
    })
  }
  function publish(s) {
    s.stage = 2
    row(s)
    sound.play('done')
    if (!lives()) return
    const market = stage.planets[on('skills')]
    stage.sparks.burst(...stage.there(market, [0, 20, 0]), ['#dcff8c', '#79e2c1', '#ffffff', '#ffd45c'], { count: 70, speed: 9, up: 3, life: 1.4, glow: 0.6, size: 0.24 })
    wait(900, () => peek(5200))
    wait(1600, () => story.chorus(s.says))
  }

  // ---- MCP servers -------------------------------------------------------------------------------------------------
  const servers = [
    { name: 'Database', color: '#5bb7ff', on: true, does: 'The bridge has carried 1,204 Bits today.' },
    { name: 'Telescope', color: '#ffd45c', does: 'I can see a comet!', run: () => stage.space.call(stage.state.seconds) },
    { name: 'Weather', color: '#79e2c1', does: 'No rain in space. I checked.' },
  ]
  /** One switch for the whole project. All three clients get it, or none of them. */
  function plug(s) {
    const set = () => {
      s.knob.setAttribute('aria-checked', String(!!s.on))
      s.el.dataset.on = !!s.on
      s.text.textContent = s.on ? 'On for every client' : 'Off. Nobody can use it'
    }
    s.knob = h('button.knob', { type: 'button', role: 'switch', 'aria-label': `${s.name} for the whole project`, onclick: () => {
      s.on = !s.on
      set()
      sound.play(s.on ? 'good' : 'hop')
      if (!s.on || !lives()) return
      peek(5600)
      wait(500, () => s.run?.())
      wait(800, () => story.chorus(s.does))
    } }, h('i', { 'aria-hidden': 'true' }))
    s.text = h('span')
    s.el = h('div.row.server', { style: `--c:${s.color}` }, h('i.fruit', { 'aria-hidden': 'true' }), h('p', h('b', s.name), s.text), h('div.who', { 'aria-hidden': 'true' }, [0, 1, 2].map((i) => sign(i))), s.knob)
    set()
    return s.el
  }
  const plugs = h('div.rows', servers.map(plug))

  // ---- The window --------------------------------------------------------------------------------------------------
  const views = { tasks: ['Tasks', board], running: ['Running', running], memory: ['Memory', memory], skills: ['Skills', learned], mcp: ['MCP', plugs] }
  /** The planet that belongs to each view. */
  const places = { tasks: on('tasks'), running: on('running'), memory: on('memory'), skills: on('skills'), mcp: on('tools') }
  let view = 'tasks'
  const name = h('b', 'your-project')
  const tabs = h(
    'div.tabs',
    { role: 'group', 'aria-label': 'What to look at' },
    Object.entries(views).map(([id, [text]]) => h('button', { type: 'button', 'aria-pressed': String(id === view), onclick: () => show(id) }, text, id === 'running' && h('small', '1'))),
  )
  function show(id, quiet) {
    view = id
    Object.keys(views).forEach((k, i) => {
      tabs.children[i].setAttribute('aria-pressed', String(k === id))
      views[k][1].inert = k !== id
      views[k][1].classList.toggle('on', k === id)
    })
    if (quiet) return
    sound.play('hop')
    if (!lives()) return
    clearTimeout(back)
    story.see(near(places[id]))
  }
  for (const [, el] of Object.values(views)) el.classList.add('view')
  box.append(
    h('div.bar', h('img', { src: 'bit.svg', width: 22, height: 22, alt: '' }), name, h('span', phone ? '3 clients' : `3 clients · ${Fl.planets.list.length} planets`)),
    tabs,
    h('div.views', board, running, memory, learned, plugs),
  )
  show('tasks', true)
  return {
    show,
    /** The same window for the project of the visitor. */
    call: (text) => (name.textContent = text),
  }
}
