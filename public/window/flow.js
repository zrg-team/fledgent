/**
 * Adding a project in the simulated app, with the steps and the words of the real one. Nothing leaves the page and
 * nothing is read from the visitor's computer. At the end `done` gets the project, and it flies to the middle of the star system.
 */
Fl.setup = ({ done, closed, chime = () => {} }) => {
  const { h, icon, number, bit, folder, logos, typed, count, beat, calm } = Fl.ui
  const PC = Fl.computer,
    S = Fl.signs.all
  const mac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
  const names = { folder: 'Folder', look: 'Compare', basics: 'Idea', alone: 'By itself', ready: 'Ready' }
  const kind = { instructions: ['Instructions', 'scroll-text'], skills: ['Skills', 'graduation-cap'], servers: ['MCP servers', 'cable'], memory: ['Memories', 'brain'] }

  const ob = h('div.ob'),
    sky = Fl.sky(ob),
    cast = Fl.cast(sky)
  const top = h('header.obTop'),
    page = h('div.obMain')
  ob.append(sky.el, top, page)
  Fl.ui.scrollHint(page)
  const x10 = Fl.ui.from('<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0l10 10M10 0L0 10"/></svg>'),
    line10 = Fl.ui.from('<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10"/></svg>'),
    box10 = Fl.ui.from('<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M.5.5h9v9h-9z"/></svg>')
  const dialog = h(
    'dialog.win',
    { 'aria-label': 'Add a project, a simulation of the Fledgent app', 'data-os': mac ? 'mac' : 'win' },
    h(
      'div.winBar',
      h('span', bit(), h('b', 'Fledgent')),
      h('span.note', h('b', 'Simulation'), ' · your files stay untouched'),
      h('span.winEnds', h('span', line10), h('span', box10), h('button', { type: 'button', 'aria-label': 'Close the simulation', onclick: () => close() }, x10)),
    ),
    ob,
  )
  document.body.append(dialog)

  let s,
    run = 0,
    timers = []
  const blank = () => ({ step: 'folder', fresh: false, name: '', about: '', added: [], from: null, checked: false, fixed: false, rule: 'newer', reached: 0, on: {} })
  const later = (ms, f) => timers.push(setTimeout(f, ms))
  const stepsOf = () => (s.fresh ? ['folder', 'basics', 'alone', 'ready'] : ['folder', 'look', 'alone', 'ready'])
  /** Everything that belongs to one page ends when the next one comes. */
  function fresh() {
    run++
    timers.forEach(clearTimeout)
    timers = []
    page.replaceChildren(cast.el)
    page.scrollTop = 0
    return run
  }
  const primary = (text, onclick, more = {}) => h('button.btn.primary.obLarge.obNext', { type: 'button', onclick, ...more }, text, icon('arrow-right'))
  const focus = (el) => matchMedia('(pointer: fine)').matches && el?.focus({ preventScroll: true })

  function bar() {
    const steps = stepsOf(),
      at = steps.indexOf(s.step),
      chosen = s.step !== 'folder' || s.making,
      leave = s.step === 'folder' ? 'Cancel' : 'Finish later',
      shortcut = s.preview && !s.making ? [h('button.btn', { type: 'button', onclick: preview }, 'Skip setup', icon('arrow-right'))] : []
    // On a phone only the signs are there, so every button says its name itself.
    top.replaceChildren(
      h('span.obBrand', chosen && s.step !== 'folder' ? h('button.btn.ghost', { type: 'button', 'aria-label': 'Back', onclick: () => (s.listed ? unlist() : go(steps[at - 1])) }, icon('arrow-left'), h('span', 'Back')) : [bit(), h('b', 'Fledgent')]),
      ...(s.step === 'folder'
        ? shortcut
        : [
            h(
              'ol.obTrack',
              { 'aria-label': 'Steps', style: `--at:${at / (steps.length - 1)}` },
              steps.map((x, i) => h('li', { 'data-s': i < at ? 'done' : i === at ? 'now' : null }, h('button', { type: 'button', 'aria-label': names[x], 'aria-current': i === at ? 'step' : null, disabled: i > s.reached || i === at, onclick: () => go(x) }, h('span', names[x])))),
            ),
          ]),
      h('button.btn.ghost.obLeave', { type: 'button', 'aria-label': leave, onclick: () => close() }, h('span', leave), icon('x')),
    )
    ob.dataset.step = s.step
  }
  function go(step) {
    s.step = step
    s.listed = false
    s.reached = Math.max(s.reached, stepsOf().indexOf(step))
    bar()
    ;({ folder: open, look: meet, basics: idea, alone: powers })[step]()
  }

  // ---- Folder ------------------------------------------------------------------------------------------------------
  let art
  /** The folder turns to the pointer, wherever it is. */
  page.addEventListener('pointermove', (e) => {
    if (!art?.isConnected || calm()) return
    const b = art.getBoundingClientRect(),
      to = (at, middle, whole) => Math.max(-1, Math.min(1, ((at - middle) / whole) * 2)).toFixed(2)
    art.style.setProperty('--tx', to(e.clientX, b.left + b.width / 2, innerWidth))
    art.style.setProperty('--ty', to(e.clientY, b.top + b.height / 2, innerHeight))
  })
  const tasks = () => h('div.ftChoice', h('label', h('input', { type: 'checkbox', name: 'tasks', checked: s.tasks, onchange: (e) => (s.tasks = e.target.checked) }), 'Tasks', h('small', 'One Markdown file per task')))
  async function browse() {
    const name = await Fl.picker(ob, mac)
    if (name) choose(name)
  }
  function choose(name) {
    const from = PC.lookAt(name)
    Object.assign(s, { fresh: false, making: false, name: slug(name), from, checked: false, fixed: false, on: { sync: true, memories: true, onDemand: true } })
    chime('open')
    go('look')
  }
  const slug = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'my-project'
  function open() {
    fresh()
    s.making = false
    s.from = null
    cast.reset()
    cast.show({ away: true })
    const places = h('div.obPlaces')
    const fill = (query = '') => {
      const hits = PC.found.filter((f) => f.name.includes(query.trim().toLowerCase()))
      places.replaceChildren(
        ...hits.map((f) => {
          const n = PC.sum(f)
          return h(
            'button.obPick',
            { type: 'button', onclick: () => choose(f.name) },
            folder({ small: true }),
            h('span.mmName', h('b.cut', f.name), h('small.cut', `${number(f.sessions)} sessions · ${f.used}`)),
            h('em', { 'data-some': n > 0 }, n ? `${number(n)} mismatch${n > 1 ? 'es' : ''}` : 'No mismatches'),
            logos(f.who),
          )
        }),
        ...(hits.length ? [] : [h('p.mmNone', `Nothing found for “${query.trim()}”.`)]),
      )
    }
    fill()
    art = h('div.obFolderAt', h('button', { type: 'button', 'aria-label': 'Choose folder', onclick: browse }, folder({ scene: 'wave' })))
    const first = h('button.btn.primary.obLarge', { type: 'button', onclick: browse }, icon('folder-open'), 'Choose folder')
    page.prepend(
      h(
        'div.obTwo',
        { 'data-page': 'open' },
        h(
          'div.obSide',
          h('header.obHead', h('h1', 'Open your project'), h('p', 'Choose its folder. Fledgent finds out what your clients know about it.')),
          art,
          tasks(),
          h('div.obActs', first, h('button.btn.obLarge', { type: 'button', onclick: making }, icon('folder-plus'), 'Start a new one')),
        ),
        h(
          'section.obBox.obFound',
          h('header', h('h2', 'Found on this computer'), h('label.shelfSearch', icon('search'), h('input', { type: 'text', name: 'search', 'aria-label': 'Search', placeholder: 'Search', oninput: (e) => fill(e.target.value) }))),
          places,
        ),
      ),
    )
    focus(first)
  }

  function making() {
    fresh()
    s.making = true
    cast.show({ away: true })
    let place = 'Projects',
      going = false
    const name = h('input.obBig', { type: 'text', name: 'project', 'aria-label': 'What is it called?', placeholder: 'trip-planner', maxlength: 24, value: s.fresh ? s.name : '', autocomplete: 'off', spellcheck: 'false' })
    const next = h('button.btn.primary.obLarge', { type: 'submit' }, 'Continue', icon('arrow-right'))
    art = h('div.obFolderAt')
    const draw = () => {
      const good = !!slugged()
      const old = art.firstChild
      if (!old || old.dataset.good !== String(good)) {
        const f = folder({ open: good, label: name.value, scene: good ? 'done' : 'thinking' })
        f.dataset.good = good
        art.replaceChildren(f)
      } else old.querySelector('b').textContent = name.value || '…'
      next.disabled = !good
    }
    const slugged = () => name.value.replace(/^-+|-+$/g, '')
    name.oninput = () => {
      const at = name.selectionStart
      name.value = name.value.toLowerCase().replace(/[\s_]+/g, '-')
      name.setSelectionRange(at, at)
      draw()
    }
    const where = h('span', { style: 'display:contents' })
    const places = () =>
      where.replaceChildren(
        ...[['Projects', 2], ['Work', 1], ['Documents', 0], ['Desktop', 0]].map(([p, n]) =>
          h('button.btn.small', { type: 'button', 'aria-pressed': String(p === place), style: p === place ? 'background:var(--selected);box-shadow:inset 0 0 0 1.5px var(--accent)' : '', onclick: () => ((place = p), places()) }, p, n > 0 && h('small', String(n))),
        ),
      )
    places()
    const view = h(
      'div.obOpen',
      h('header.obHead', h('h1', 'What is it called?'), h('p', 'Fledgent makes the folder for you.')),
      art,
      h(
        'form.obCalled',
        {
          onsubmit: async (e) => {
            e.preventDefault()
            const n = slugged()
            if (!n || going) return
            going = true
            view.dataset.going = ''
            sky.burst(art, 'good', 30)
            chime('open')
            await beat(320)
            Object.assign(s, { fresh: true, name: n, from: { name: n, things: 0, memories: 0, gaps: null, part: 100 }, fixed: true, on: { sync: true, onDemand: true } })
            go('basics')
          },
        },
        name,
        h('div.obWhere', h('span', 'It goes into'), where, h('button.btn.small.ghost', { type: 'button', onclick: async () => {
          const p = await Fl.picker(ob, mac)
          if (p) ((place = p), places(), where.append(h('button.btn.small', { type: 'button', 'aria-pressed': 'true', style: 'background:var(--selected);box-shadow:inset 0 0 0 1.5px var(--accent)' }, p)))
        } }, icon('folder-open'), 'Somewhere else')),
        h('label.obGit', h('input', { type: 'checkbox', name: 'git', checked: true }), 'Start a Git repository'),
        tasks(),
        h('div.obActs', h('button.btn.ghost.obLarge', { type: 'button', onclick: open }, 'Back'), next),
      ),
    )
    page.prepend(view)
    draw()
    name.focus({ preventScroll: true })
  }

  // ---- Compare -----------------------------------------------------------------------------------------------------
  const guessText = () => (s.from.guess === 1 ? '1 has no proof. Use' : `${number(s.from.guess)} have no proof. Use`)
  const rules = [['newer', 'the newer one'], ['most', 'what most of them have'], ['0', `what ${S[0].name} has`], ['1', `what ${S[1].name} has`], ['2', `what ${S[2].name} has`]]
  const ruleChoice = (short) =>
    s.from.guess > 0 &&
    h('label.obRule', icon('scale'), h('span', short ? 'No proof? Use' : guessText()), h('select', { name: 'proof', onchange: (e) => (s.rule = e.target.value) }, rules.map(([v, t]) => h('option', { value: v, selected: s.rule === v }, t))))
  const fixText = () => {
    const n = PC.sum(s.from),
      f = s.from
    return f.stay ? `Fix ${number(n - f.stay)} automatically` : n === 1 ? 'Fix it automatically' : `Fix all ${number(n)} automatically`
  }
  function settledBy() {
    const f = s.from,
      clear = PC.sum(f) - f.guess - f.stay,
      by = { newer: 'the newer one counts', most: 'it is what most of them have', 0: `it is what ${S[0].name} has`, 1: `it is what ${S[1].name} has`, 2: `it is what ${S[2].name} has` }[s.rule]
    return [clear > 0 && `${number(clear)} ${clear === 1 ? 'was' : 'were'} clear.`, f.guess > 0 && `For ${number(f.guess)} ${by}.`, f.stay > 0 && `${f.stay} ${f.stay === 1 ? 'stays' : 'stay'} as ${f.stay === 1 ? 'it is' : 'they are'}, to be safe.`].filter(Boolean).join(' ')
  }
  const knownBefore = () => [0, 1, 2].map((i) => Math.round(s.from.things * (s.from.part / 100) + s.from.memories * [0.42, 0.3, 0.2][i] + i * 2))
  const knownAfter = () => s.from.things + (s.on.sync ? s.from.memories : 0)
  const talksOf = () => PC.talks.filter((t) => s.from.gaps[t.area][t.link === 'ask' ? 0 : 1] > 0)

  async function meet() {
    const id = fresh(),
      f = s.from,
      all = PC.sum(f)
    cast.face = f.name.length * 7 + 3
    const h1 = h('h1', { 'aria-live': 'polite' }),
      sub = h('p'),
      head = h('header.obHead', h1, sub),
      foot = h('footer.obFoot', { 'data-quiet': true })
    page.prepend(head)
    page.append(foot)
    if (!s.checked) {
      h1.textContent = 'Comparing your clients…'
      sub.textContent = 'Reading their instructions, skills and MCP servers'
      foot.append(h('div.obActs', primary('…', null, { disabled: true })))
      cast.show({ bit: 'searching' })
      await beat(500)
      if (id !== run) return
      for (const [i, name] of ['CLAUDE.md', 'AGENTS.md', 'AGENTS.md'].entries()) void sky.fly(cast.core, sky.node('c' + i), name, { takes: 620, delay: i * 90 })
      const began = performance.now(),
        takes = calm() ? 1 : 900
      await new Promise((ok) => {
        requestAnimationFrame(function step(now) {
          const p = Math.min(1, Math.max(0, now - began) / takes)
          sub.textContent = `${number(Math.round(f.things * p))} instructions, skills and servers so far`
          p < 1 && id === run ? requestAnimationFrame(step) : ok()
        })
      })
      if (id !== run) return
      s.checked = true
      sky.burst(cast.core, all ? 'ask' : 'good', 26)
      chime(all ? 'hm' : 'good')
    }
    if (s.fixed && all) return settled(id, h1, sub, foot)
    if (!all) {
      h1.textContent = 'No mismatches'
      sub.textContent = `All ${f.things} things are the same for every client. Compared in 0.1 s, without a model.`
      cast.show({ part: 100, counts: knownBefore(), bit: 'party', links: ['good', 'good', 'good'], glow: true, extra: () => ({ text: 'Same here.', tone: 'good' }) })
      foot.replaceChildren(h('div.obActs', primary('Continue', () => go('alone'))), h('div.obQuiet', h('p', icon('undo-2'), 'Your files stay as they are.')))
      foot.removeAttribute('data-quiet')
      return
    }
    const talks = talksOf()
    let turn = 0,
      held = null,
      fixing = false
    const tiles = [...PC.areas, 'memory'].map((area) => {
      const [name, ico] = kind[area],
        g = f.gaps[area] ?? [0, 0, 0],
        n = area === 'memory' ? f.memories : g[0] + g[1] + g[2],
        about = area === 'memory' ? ['To share with all'] : [g[0] && `${g[0]} different`, g[1] && `${g[1]} missing`, g[2] && `${g[2]} skipped`].filter(Boolean)
      return h(
        'button',
        {
          type: 'button', disabled: !n, 'data-area': area,
          onpointerenter: () => area !== 'memory' && talks.some((t) => t.area === area) && ((held = area), (turn = 0), say()),
          onpointerleave: () => (held = null),
          onclick: () => listed(area === 'memory' ? 'all' : area),
        },
        icon(ico),
        h('span', h('b', name + ' ', n > 0 && h('em', number(n))), h('small.cut', n ? about.map((x) => h('span', x)) : 'All the same')),
      )
    })
    const box = h('div.obTiles', tiles)
    h1.replaceChildren(h('span'), all > 1 ? ' mismatches' : ' mismatch')
    h1.firstChild.dataset.n = 0
    count(h1.firstChild, all, 500)
    sub.textContent = `Same project, but your clients do not know the same. ${number(f.things)} things compared in ${f.things > 300 ? '0.4' : '0.2'} s, without a model.`
    head.append(box)
    const act = primary(fixText(), order)
    foot.replaceChildren(
      h('div.obActs', act, h('button.btn.ghost.obLarge', { type: 'button', onclick: () => listed('all') }, icon('list'), 'See them all')),
      h('div.obQuiet', ruleChoice(), h('p', icon('undo-2'), 'Your files stay. You can change it later.')),
    )
    foot.removeAttribute('data-quiet')
    focus(act)

    function say() {
      if (id !== run || fixing || s.listed) return
      const heard = held ? talks.filter((t) => t.area === held) : talks,
        t = heard[turn % (heard.length || 1)]
      if (!t) return
      tiles.forEach((x) => (x.dataset.area === t.area ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current')))
      cast.show({
        part: f.part, counts: knownBefore(), bit: 'done', ask: t.ask,
        says: t.says.map(([text, where], i) => (text ? { text, from: where, tone: t.link, newer: t.newer === i && s.rule === 'newer' } : { text: where, tone: 'ask' })),
        links: t.says.map(([text]) => (text ? t.link : 'off')),
        hint: { title: t.hint[0], text: t.hint[1] },
        extra: () => ({ text: 'I just got here.', tone: 'none' }),
      })
    }
    say()
    const tick = () => {
      turn++
      say()
      later(3600, tick)
    }
    if (talks.length > 1 && !calm()) later(3600, tick)

    async function order() {
      if (fixing) return
      fixing = true
      act.disabled = true
      box.dataset.busy = ''
      tiles.forEach((x) => x.removeAttribute('aria-current'))
      h1.firstChild.dataset.n = all
      count(h1.firstChild, f.stay, 900)
      chime('work')
      cast.show({ part: after(), counts: knownBefore(), bit: 'multitasking', links: ['good', 'good', 'good'] })
      await Promise.all(talks.map((t, i) => sky.fly(sky.node('c' + Math.max(0, t.says.findIndex(([x]) => x))), cast.core, t.learned, { takes: 520, delay: i * 95 })))
      if (id !== run) return
      for (const c of cast.joined) {
        const plate = sky.node('c' + c.sign)
        void sky.run(cast.core, plate, 'good', 9).then(() => sky.burst(plate, 'good', 8))
      }
      await beat(320)
      if (id !== run) return
      s.fixed = true
      sky.burst(cast.core, 'good', 50)
      chime('good')
      head.querySelector('.obTiles')?.remove()
      settled(id, h1, sub, foot)
    }
  }
  const after = () => (s.from.stay ? 98 : 100)
  function settled(id, h1, sub, foot) {
    const f = s.from,
      talks = talksOf()
    h1.textContent = `${number(PC.sum(f) - f.stay)} settled`
    sub.textContent = settledBy()
    const news = [0, 1, 2].map((i) => talks.filter((t) => !t.says[i][0] || (t.link === 'ask' && t.says[i][0] !== t.hint[0])).map((t) => t.learned))
    const each = Math.max(1, Math.round(PC.sum(f) / 3))
    cast.show({
      part: after(), counts: [0, 1, 2].map(() => knownAfter()), bit: 'party', links: ['good', 'good', 'good'], glow: true,
      says: news.map((x) => (x.length ? { lines: x.slice(0, 2), more: Math.max(x.length - 2, each - 2), tone: 'good' } : { text: 'I knew all of it.', tone: 'none' })),
      extra: (c, i) => ({ lines: [talks[i % talks.length].learned, 'Everything else, too'], more: PC.sum(f), tone: 'good' }),
    })
    const act = primary('Continue', () => go('alone'))
    foot.replaceChildren(
      h('div.obActs', act, h('button.btn.ghost.obLarge', { type: 'button', onclick: () => listed('all') }, icon('list'), f.guess ? `See the ${f.guess > 1 ? number(f.guess) + ' ' : ''}best guess${f.guess > 1 ? 'es' : ''}` : 'See them all')),
      h('div.obQuiet', h('p', icon('undo-2'), 'Your files stay as they are.')),
    )
    foot.removeAttribute('data-quiet')
    focus(act)
  }

  /** Everything that does not match, one line each. */
  function listed(area) {
    fresh()
    s.listed = true
    bar()
    cast.show({ away: true })
    const f = s.from,
      all = PC.sum(f)
    let now = area
    const left = Object.fromEntries(PC.areas.map((a) => [a, f.gaps[a].reduce((n, v) => n + v, 0)]))
    const rows = PC.rows.filter((r) => left[r[0]]-- > 0)
    const list = h('div.mmList', { tabindex: 0, role: 'region', 'aria-label': 'Compare' }),
      tabs = h('div.mmOnly', { role: 'group', 'aria-label': 'Kind of thing' }),
      box = h('section.obBox.mmBox', { style: '--clients:3', 'data-fixing': s.fixed }, tabs, list)
    const h1 = h('h1', { 'aria-live': 'polite' }),
      sub = h('p'),
      acts = h('div.obActs')
    const heads = () => {
      h1.textContent = s.fixed ? `${number(all - f.stay)} settled` : `${number(all)} mismatch${all > 1 ? 'es' : ''}`
      sub.textContent = s.fixed ? settledBy() : 'You do not have to choose. All of them have an answer already.'
      acts.replaceChildren(
        s.fixed
          ? h('button.btn.primary.obLarge', { type: 'button', onclick: () => go('alone') }, 'Continue', icon('arrow-right'))
          : h('button.btn.primary.obLarge', {
              type: 'button',
              onclick: async (e) => {
                e.currentTarget.disabled = true
                box.dataset.fixing = ''
                chime('work')
                await beat(700)
                s.fixed = true
                chime('good')
                if (s.listed) heads()
              },
            }, fixText()),
      )
    }
    const cell = (text, i, r, right) => {
      const lack = text === 0,
        has = text === 1,
        guess = r[6]
      if (guess)
        return h('button.mmCell', { type: 'button', 'data-client': S[i].name, 'data-pick': true, 'aria-pressed': String(text === (r.chosen ?? right)), onclick: () => ((r.chosen = text), fill()) }, h('span.cut', text))
      return h('span.mmCell', { 'data-client': S[i].name, 'data-is': lack ? 'none' : has || text === right || !right ? 'has' : 'wrong' }, (lack || has) && icon(lack ? 'x' : 'check'), h('span.cut', lack ? 'Missing' : has ? 'Has it' : text))
    }
    function fill() {
      const areas = PC.areas.filter((a) => now === 'all' || now === a)
      tabs.replaceChildren(
        ...['all', ...PC.areas].map((a) => {
          const n = a === 'all' ? all : f.gaps[a].reduce((m, v) => m + v, 0)
          return n > 0 && h('button', { type: 'button', 'aria-pressed': String(now === a), onclick: () => ((now = a), fill()) }, a === 'all' ? 'All' : kind[a][0], ' ', h('small', number(n)))
        }).filter(Boolean),
        ...(f.guess ? [ruleChoice(true)] : []),
      )
      let i = 0
      list.replaceChildren(
        h('div.mmHeads', { 'aria-hidden': 'true' }, h('span'), h('span'), [0, 1, 2].map((c) => h('span', Fl.ui.logo(c), h('b.cut', S[c].name))), h('span', 'From now on')),
        ...areas.flatMap((a) => {
          const of = rows.filter((r) => r[0] === a),
            n = f.gaps[a].reduce((m, v) => m + v, 0)
          if (!n) return []
          return [
            h('div.mmPart', h('h2', kind[a][0], h('small', number(n)))),
            ...of.map((r) => {
              const right = r[5] ?? '',
                flat = typeof r[2] === 'string',
                end = !flat ? 'All get it' : (r.chosen ?? right) || 'Stays as it is'
              return h(
                'div.mmRow',
                { style: `--i:${i++}` },
                h('i.mmIcon', icon(kind[a][1]), icon('check')),
                h('span.mmName', h('b.cut', r[1]), h('small.cut', !flat ? 'Nobody says otherwise' : r[6] ? (r.chosen ? 'You chose this' : 'Best guess: newer') : right ? 'Your project uses it' : 'The settings of your clients stay')),
                h('div.mmCells', [2, 3, 4].map((k, c) => cell(r[k], c, r, right))),
                h('span.mmEnd', { 'data-s': end === 'Stays as it is' ? 'drop' : null }, icon('arrow-right'), h('b.cut', end)),
              )
            }),
            ...(n > of.length ? [h('p.mmNone', { style: 'padding:14px' }, `And ${number(n - of.length)} more like these. One click settles them, too.`)] : []),
          ]
        }),
      )
    }
    heads()
    fill()
    page.prepend(h('div.obSheet', h('header', h('div.obHead', h1, sub), acts), box, h('p.obQuiet', icon('undo-2'), 'Your files stay. You can change it later.')))
  }
  function unlist() {
    s.listed = false
    bar()
    meet()
  }

  // ---- Idea --------------------------------------------------------------------------------------------------------
  function idea() {
    const id = fresh()
    cast.face = s.name.length * 7 + 3
    let heard = ''
    const show = (told) => {
      const n = s.added.length + (s.about ? 1 : 0)
      cast.show({ part: 100, counts: [n, n, n], bit: heard ? 'done' : told ? 'learning' : 'thinking', links: ['good', 'good', 'good'], says: heard ? [0, 1, 2].map(() => ({ text: heard, tone: 'good' })) : [], extra: () => heard && { text: heard, tone: 'good' } })
    }
    const short = (t, n = 60) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)
    let quiet = 0
    /** From where it was said into the project, and from there to all of them. */
    async function say(from, words, told) {
      show(told)
      await sky.fly(from, cast.core, short(words), { takes: 620 })
      if (id !== run) return
      for (const c of cast.joined) {
        const plate = sky.node('c' + c.sign)
        void sky.run(cast.core, plate).then(() => sky.burst(plate, 'good', 8))
      }
      await beat(420)
      if (id !== run) return
      heard = short(words)
      chime('good')
      show(true)
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        heard = ''
        if (id === run) show(true)
      }, 2600)
      timers.push(quiet)
    }
    show(false)
    cast.joined = () => show(!!s.about)
    const field = h('textarea', { name: 'about', rows: 2, maxlength: 300, 'aria-label': 'What are you building?', value: s.about })
    const send = h('button.btn.obLarge', { type: 'submit' })
    const label = () => {
      const has = !!field.value.trim()
      send.classList.toggle('primary', has)
      send.replaceChildren(has ? 'Tell them' : 'Skip', icon('arrow-right'))
    }
    label()
    field.oninput = label
    field.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      field.form.requestSubmit()
    }
    // Examples that are typed into the empty field, one after the other.
    let n = 0,
      i = 0
    const example = () => {
      const words = PC.examples[i % PC.examples.length]
      field.placeholder = words.slice(0, ++n)
      if (n > words.length) {
        n = 0
        i++
      }
      later(n ? 42 : 1900, example)
    }
    if (calm()) field.placeholder = PC.examples[0]
    else later(700, example)
    const head = h('header.obHead', h('h1', 'What are you building?'), h('p', 'Say it once. Every session starts with it.'))
    const foot = h(
      'footer.obFoot',
      h(
        'form.obTell',
        {
          onsubmit: (e) => {
            e.preventDefault()
            const text = field.value.trim()
            s.about = text
            if (text) void say(field, text, true)
            how()
          },
        },
        field,
        send,
      ),
      h('button.link', { type: 'button', onclick: () => ((field.value = PC.examples[Math.floor(Math.random() * 3)]), label(), field.focus()) }, icon('sparkles'), 'Fill in an example'),
    )
    page.prepend(head)
    page.append(foot)
    field.focus({ preventScroll: true })

    function how() {
      const all = [...PC.usual],
        chips = h('div.obChips')
      const has = (t) => s.added.includes(t)
      const chip = (text) =>
        h(
          'button.obChip',
          {
            type: 'button', 'aria-pressed': String(has(text)),
            onclick: (e) => {
              if (has(text)) {
                s.added = s.added.filter((x) => x !== text)
                show(true)
              } else {
                s.added.push(text)
                void say(e.currentTarget, text, true)
              }
              fill()
            },
          },
          icon(has(text) ? 'check' : 'plus'),
          text,
        )
      const own = h('input', { type: 'text', name: 'rule', 'aria-label': 'Something that always counts', placeholder: 'Something that always counts', maxlength: 80 }),
        form = h('form.obOwn', {
          onsubmit: (e) => {
            e.preventDefault()
            const text = own.value.trim()
            if (!text || has(text)) return
            s.added.push(text)
            void say(form, text, true)
            own.value = ''
            fill()
            own.focus()
          },
        }, icon('plus'), own)
      const fill = () => {
        const typing = document.activeElement === own
        chips.replaceChildren(...all.map(chip), ...s.added.filter((x) => !all.includes(x)).map(chip), form)
        if (typing) own.focus()
      }
      fill()
      head.replaceWith(h('header.obHead', h('h1', 'How do you like to work?'), h('p', 'Click what counts here, too. It comes from your other projects.')))
      foot.replaceChildren(chips, primary('Continue', () => go('alone')))
      if (!s.about) show(true)
    }
  }

  // ---- By itself ---------------------------------------------------------------------------------------------------
  function powers() {
    fresh()
    cast.show({ away: true })
    const face = Fl.bits.face(h('canvas.avatar', { 'aria-hidden': 'true' }), Fl.team[(s.name.length * 7 + 3) % Fl.team.length])
    const what = h('button.obWhat', { type: 'button', title: 'Click to give it another name' }, face, h('b.cut', s.name), icon('pencil'))
    // Its name is changed where it stands.
    what.onclick = () => {
      const input = h('input', { type: 'text', name: 'name', value: s.name, maxlength: 24, 'aria-label': 'Name', style: 'height:30px;width:200px;border:0;background:none;box-shadow:none;font-weight:600;font-size:14px' }),
        pill = h('span.obWhat', { style: 'display:inline-flex;align-items:center' }, face, input)
      const end = () => {
        s.name = slug(input.value)
        what.querySelector('b').textContent = s.name
        what.prepend(face)
        pill.replaceWith(what)
      }
      input.onblur = end
      input.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          input.blur()
        }
      }
      what.replaceWith(pill)
      input.focus()
      input.select()
    }
    const together = h('p.obQuiet', { role: 'status' }),
      memories = s.from.memories
    const sum = () => {
      const n = Fl.powers.asks(s.on, memories)
      together.textContent = n ? `Together: up to ${n} short questions a day from your own plan` : 'Together: nothing from your plan'
    }
    sum()
    const cards = Fl.powers.list.map((p) => {
      const takes = h('small'),
        write = () => {
          const apart = p.id === 'sync' && !s.on.sync && memories > 0
          takes.toggleAttribute('data-ask', apart)
          takes.textContent = apart ? `${memories} memories stay with the client that has them` : typeof p.takes === 'function' ? p.takes(memories) : p.takes
        }
      write()
      const knob = h('span.switch', { 'aria-hidden': 'true', 'data-on': !!s.on[p.id] }, h('span')),
        picture = h('span.obArt', { 'aria-hidden': 'true' }, p.art())
      return h(
        'button.obPower',
        {
          type: 'button', role: 'switch', 'aria-checked': String(!!s.on[p.id]),
          onclick: (e) => {
            const on = (s.on[p.id] = !s.on[p.id])
            e.currentTarget.setAttribute('aria-checked', String(on))
            knob.toggleAttribute('data-on', on)
            if (on) sky.burst(picture, 'good', 26)
            chime(on ? 'good' : 'open')
            write()
            sum()
          },
        },
        picture,
        h('span.obPowerName', h('b', p.name), knob),
        h('span.obPowerAbout', p.about),
        takes,
      )
    })
    const end = primary('Finish setup', () => leave())
    page.append(
      h(
        'div.obPowers',
        h('header.obHead', what, h('h1', 'What should happen by itself?'), h('p', 'Click a card to turn it on or off. You can change your mind at any time.')),
        h('div.obCards', cards),
        h('footer.obFoot', end, together, h('p.obQuiet', `Fledgent adds ${cast.joined.length} small files to the folder, one for each client. None of your files changes.`)),
      ),
    )
    focus(end)
  }

  // ---- Out of the window and into the star system ----------------------------------------------------------------------
  function preview() {
    Object.assign(s, { fresh: true, name: 'orbit-shop', about: 'Stop duplicate orders at checkout.', added: ['Write a failing test before the fix'] })
    leave(true)
  }
  function leave(preview = false) {
    const guests = cast.joined.map((c) => c.sign)
    const plan = { name: s.name, idea: s.about, rules: [...s.added, ...(s.fresh ? [] : talksOf().map((t) => t.learned))], fresh: s.fresh, guests, from: s.from, on: { ...s.on } }
    run++
    timers.forEach(clearTimeout)
    dialog.dataset.going = ''
    done(plan, dialog, () => {
      sky.stop()
      delete dialog.dataset.going
      dialog.close()
      page.replaceChildren()
    }, preview)
  }
  function close() {
    if (dialog.hasAttribute('data-going')) return
    run++
    timers.forEach(clearTimeout)
    sky.stop()
    dialog.close()
    closed?.()
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (s.listed) return unlist()
    close()
  })
  return {
    dialog,
    open(at) {
      s = blank()
      s.preview = at === 'preview'
      dialog.showModal()
      sky.start()
      bar()
      open()
      if (at === 'new') making()
    },
    close,
    /**
     * Copies of the pages, only to be looked at. The browser stops for a moment when it draws something of a new kind,
     * so the page lets it draw all of this once at the start, where nobody sees it.
     */
    copies() {
      const all = [],
        copy = () => all.push(h('div.win', { 'data-os': dialog.dataset.os }, [...dialog.cloneNode(true).childNodes]))
      s = blank()
      go('folder')
      copy()
      Fl.picker(ob, mac)
      copy()
      ob.lastChild.remove()
      Object.assign(s, { fresh: true, name: 'my-project', from: { name: 'my-project', things: 0, memories: 0, gaps: null, part: 100 }, fixed: true, on: { sync: true, onDemand: true } })
      go('basics')
      copy()
      go('alone')
      copy()
      fresh()
      page.replaceChildren()
      return all
    },
    get step() {
      return s?.step
    },
  }
}
