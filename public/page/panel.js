/**
 * The small window of the chapter "One place". It shows the village the way the app shows a project: its tasks, who is
 * running, what everybody remembers and what they can do. Whatever one does in it happens in the village.
 */
Fl.panel = ({ stage, story, phone, paint }) => {
  const { h, number } = Fl.ui
  const S = Fl.signs.all,
    sound = Fl.sound,
    box = document.querySelector('#panel'),
    /** Without a village the window still works, only nobody runs. */
    lives = () => !!stage && !stage.state.tired
  const sign = (i, size = 44) => Fl.signs.canvasOf(S[i], size)
  const wait = (ms, fn) => setTimeout(fn, ms)

  // ---- The village -------------------------------------------------------------------------------------------------
  /** Somebody with this sign who can be seen, close to the flag if possible. */
  function somebody(i) {
    const { army, flag } = stage
    let best = null,
      low = 1e9
    for (const s of army.squads) {
      if (s.islet || (i != null && s.sign !== i)) continue
      const b = s.bearer,
        p = stage.where([b.x, b.y + 1, b.z])
      if (!p || p[0] < 40 || p[0] > innerWidth - 40 || p[1] < 90 || p[1] > innerHeight - 60) continue
      const far = Math.hypot(b.x - flag.x, b.z - flag.z)
      if (far < low) {
        low = far
        best = b
      }
    }
    return best
  }
  function say(i, text, more = {}) {
    if (!lives()) return
    const b = somebody(i) ?? somebody()
    if (b) stage.talk.say(() => stage.head(b, 0.9), text, { sign: i ?? b.sign, ms: 2600, ...more })
  }

  // ---- Tasks -------------------------------------------------------------------------------------------------------
  const LANES = ['To do', 'In progress', 'Done']
  const tasks = [
    { text: 'Turn on the lights', back: 'Let the sun rise', at: 0, run: (on) => story?.hour(on ? 4 : null), says: ['Click. Click. Click.', 'Good morning again!'] },
    { text: 'Throw a party', back: 'Another party', at: 0, run: () => stage.party(16), says: ['Cake is a dependency.', 'Again? Again!'] },
    { text: 'Build it in gold', back: 'Take the gold off', at: 0, run: (on) => paint(on ? 'Gold' : 'As it was'), says: ['Shiny! It costs nothing.', 'It was heavy, anyway.'] },
    { text: 'Water the tree', at: 1, sign: 5, run: () => (Fl.places.grown = Math.min(1, Fl.places.grown + 0.16)) },
    { text: 'Turn the houses over', at: 2, sign: 1 },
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
    t.sign = [0, 1, 2, 8, 11, 4, 16][hands++ % 7]
    t.at = 1
    draw()
    sound.play('hop')
    say(t.sign, 'On it.')
    wait(700, () => lives() && story.peek(4.6))
    wait(1200, () => {
      if (lives()) t.run(!t.turned)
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
    { sign: 0, text: 'Carries bricks to the library', from: 252 },
    { sign: 2, text: 'Checks the bridge. Then checks it again', from: 723 },
    { sign: 11, text: 'Toasts bread for everybody', from: 95 },
    { sign: 5, text: 'Waits to be released', from: 5025 },
  ]
  const clock = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' : '') + String(Math.floor(s / 60) % 60) + ':' + String(Math.floor(s) % 60).padStart(2, '0')
  const colors = [
    ['Blue', '#3f6fe0', 'Blue it is.'],
    ['Violet', '#7d4fd0', 'Very royal.'],
    ['Red', null, 'Back to red. A classic.'],
  ]
  const asked = h('p', h('b', 'Codex'), h('span', 'Which color should the roofs get?'))
  const running = h(
    'div.rows.running',
    h(
      'div.row.asks',
      sign(1),
      asked,
      h('div.choices', { role: 'group', 'aria-label': 'Color of the roofs' }, colors.map(([name, hex, answer]) =>
        h('button', { type: 'button', style: `--c:${hex ?? '#e2503f'}`, onclick: () => {
          asked.lastChild.textContent = `${answer} Or rather another one?`
          sound.play('good')
          if (!lives()) return
          stage.roofs(hex)
          say(1, answer, { cls: 'good' })
        } }, h('i', { 'aria-hidden': 'true' }), name),
      )),
    ),
    runs.map((r) =>
      h('button.row', { type: 'button', onclick: () => {
        sound.play('hop')
        if (!lives()) return
        const b = somebody(r.sign)
        if (!b) return
        for (const o of b.squad.list) o.hop = 1.2
        say(r.sign, 'Here!')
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
    ['The lake was always a lake.', 2],
    ['Fridays are for bread, not for releases.', 1],
  ]
  const memory = h(
    'div.rows',
    notes.map(([text, i]) =>
      h('button.row', { type: 'button', onclick: () => {
        sound.play('good')
        story?.chorus(text)
      } }, sign(i), h('p', h('b', text), h('span', `Written down by ${S[i].name}. Everybody knows it.`)), h('em', 'Ask them')),
    ),
  )

  // ---- Skills ------------------------------------------------------------------------------------------------------
  const skills = [
    { name: 'Build bridges', stage: 2 },
    { name: 'Make coffee', stage: 0, without: 4, with: 9, says: 'I can make coffee now.' },
    { name: 'Park a dragon', stage: 0, without: 1, with: 8, says: 'The dragon is parked.' },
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
    Fl.places.grown = Math.min(1, Fl.places.grown + 0.28)
    if (!lives()) return
    const [, , , tree] = Fl.places.at
    stage.sparks.burst(tree.x, 8, tree.z, ['#dcff8c', '#79e2c1', '#ffffff', '#ffd45c'], { count: 70, speed: 9, up: 3, life: 1.4, glow: 0.6, size: 0.2 })
    story.chorus(s.says)
  }

  // ---- The window --------------------------------------------------------------------------------------------------
  const views = { tasks: ['Tasks', board], running: ['Running', running], memory: ['Memory', memory], skills: ['Skills', learned] }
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
    story?.see(id)
    if (!quiet) sound.play('hop')
  }
  for (const [, el] of Object.values(views)) el.classList.add('view')
  box.append(
    h('div.bar', h('img', { src: 'bit.svg', width: 22, height: 22, alt: '' }), name, h('span', phone ? '17 harnesses' : `${number(stage?.army.size ?? 2400)} Bits · 17 harnesses`)),
    tabs,
    h('div.views', board, running, memory, learned),
  )
  show('tasks', true)
  return {
    show,
    /** The same window for the project of the visitor. */
    call: (text) => (name.textContent = text),
  }
}
