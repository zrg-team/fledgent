;(() => {
  const $ = (s) => document.querySelector(s)
  const all = (s) => [...document.querySelectorAll(s)]
  const ico = (id) => '<svg class="ico" aria-hidden="true"><use href="#' + id + '"/></svg>'
  const agents = all('.agent')
  const clients = agents.map((button) => button.textContent)
  // A tiny display alphabet for the phrase in the sky.
  const type = {
    B: [
      '11111110',
      '11111111',
      '11000011',
      '11000011',
      '11111110',
      '11111110',
      '11000011',
      '11000011',
      '11111111',
      '11111110',
    ],
    i: ['11', '11', '00', '11', '11', '11', '11', '11', '11', '11'],
    t: [
      '000000',
      '011000',
      '011000',
      '111111',
      '111111',
      '011000',
      '011000',
      '011000',
      '011111',
      '001111',
    ],
    s: ['', '', '', '0111111', '1111111', '1100000', '0111110', '0000011', '1111111', '1111110'],
    b: [
      '1100000',
      '1100000',
      '1100000',
      '1111110',
      '1111111',
      '1100011',
      '1100011',
      '1100011',
      '1111111',
      '1111110',
    ],
    u: ['', '', '', '1100011', '1100011', '1100011', '1100011', '1100011', '1111111', '0111111'],
    l: ['11', '11', '11', '11', '11', '11', '11', '11', '11', '11'],
    d: [
      '0000011',
      '0000011',
      '0000011',
      '0111111',
      '1111111',
      '1100011',
      '1100011',
      '1100011',
      '1111111',
      '0111111',
    ],
    '.': ['', '', '', '', '', '', '', '', '11', '11'],
  }
  const title = $('.pixel')
  let offset = 0,
    path = ''
  for (const letter of title.textContent) {
    if (letter === ' ') {
      offset += 3
      continue
    }
    const glyph = type[letter]
    glyph.forEach((row, y) => {
      for (const match of row.matchAll(/1+/g)) {
        const w = match[0].length
        path += 'M' + (offset + match.index) + ' ' + y + 'h' + w + 'v1h-' + w + 'Z'
      }
    })
    offset += Math.max(...glyph.map((r) => r.length)) + 1.35
  }
  title.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 ' +
    (offset - 1.35) +
    ' 10" fill="currentColor"><path d="' +
    path +
    '"/></svg>'
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')

  const worlds = Valley.names.map(() => ({ project: null, previous: null, remembered: [] }))
  const templates = Projects.templates
  let season = 0,
    elapsed = 0,
    last = 0,
    paused = false,
    background = true,
    sound = false
  let reduceMotion = reduce.matches,
    focused = 0,
    celebration = 0
  const active = () => worlds[season].project
  const live = () => active() && active().part < 3
  const scene = { kind: null, progress: 0, lead: 0, party: 0, helper: null }
  const stepTime = 4
  const slot = () => worlds[season]
  const owner = (p, i) => (p.first + i) % 3
  const dialogOpen = () => document.querySelector('dialog[open]')
  function chime(...notes) {
    if (sound) notes.forEach((n, i) => Projects.note(n, 0.26, i * 0.09))
  }
  function control(btn, icon, title) {
    btn.innerHTML = ico(icon)
    btn.title = title
    btn.setAttribute('aria-label', title)
  }
  function repaint() {
    const p = active()
    scene.kind = p?.kind ?? null
    scene.helper = live() ? p.member : null
    scene.progress = p ? Math.min(1, p.time / (3 * stepTime)) : 0
    scene.lead = live() ? owner(p, p.part) : 0
    scene.party = reduceMotion ? 0 : celebration
    Valley.draw(reduceMotion ? 1 : elapsed, scene)
  }
  function renderStatus() {
    const p = active()
    $('#intro').hidden = !!p
    $('.status').hidden = !p
    $('#world').classList.toggle('building', !!p)
    agents.forEach((button, i) => {
      const busy = live() && owner(p, p.part) === i
      button.classList.toggle('busy', Boolean(busy))
      const role = Team[Valley.leads[i]].name
      button.setAttribute('aria-label', 'Meet ' + clients[i] + ', ' + role)
    })
    if (p) {
      $('#project-title').textContent = p.name
      $('.meter').hidden = !live()
      $('#running').hidden = !live()
      $('#finished').hidden = Boolean(live())
      $('#phase').textContent = live()
        ? paused
          ? 'Simulation · Paused'
          : 'Simulation · Step ' + (p.part + 1) + ' of 3'
        : 'Simulation · Project ready'
      $('#rule').textContent = '↻  ' + templates[p.kind].rules[p.rule]
      $('#rule').setAttribute('aria-label', 'Change rule. ' + templates[p.kind].rules[p.rule])
      const client = owner(p, p.part)
      const partner = p.member !== null && !Valley.leads.includes(p.member) ? Team[p.member].name : null
      $('#step').textContent = live()
        ? (partner ?? Team[Valley.leads[client]].name) +
          ' via ' +
          clients[client] +
          ' · ' +
          templates[p.kind].steps[p.part]
        : partner
          ? partner + ' and your demo team finished their checks.'
          : 'Built and checked by your demo team.'
      updateMeter(p)
    }
    repaint()
  }
  function updateMeter(p) {
    const amount = Math.floor((100 * p.time) / (stepTime * 3))
    if ($('progress').value !== amount || !$('.meter span').textContent) {
      $('progress').value = amount
      $('.meter span').textContent = amount + '%'
    }
  }
  function locate() {
    Valley.resize(season)
    $('#place').textContent = Valley.names[season]
    renderStatus()
  }
  function changeWorld(direction) {
    season = (season + direction + worlds.length) % worlds.length
    celebration = 0
    locate()
    chime(55 + season * 2, 62 + season * 2)
  }
  $('#next').onclick = () => changeWorld(1)
  $('#prev').onclick = () => changeWorld(-1)
  $('#audio').onclick = () => {
    sound = !sound
    if (sound) Projects.enableAudio()
    control($('#audio'), sound ? 'sound' : 'mute', sound ? 'Turn sound off' : 'Turn sound on')
    chime(64, 67, 72)
  }
  function motionStop(stop) {
    paused = stop
    control($('#motion'), paused ? 'play' : 'pause', paused ? 'Resume demo' : 'Pause demo')
    if (live())
      $('#phase').textContent = paused
        ? 'Simulation · Paused'
        : 'Simulation · Step ' + (active().part + 1) + ' of 3'
  }
  $('#motion').onclick = () => {
    if (reduceMotion && !live()) {
      reduceMotion = false
      motionStop(false)
    } else motionStop(!paused)
    repaint()
  }
  if (reduceMotion) control($('#motion'), 'play', 'Animate the world')
  reduce.onchange = (e) => {
    reduceMotion = e.matches
    motionStop(false)
    if (reduceMotion) control($('#motion'), 'play', 'Animate the world')
    repaint()
  }
  $('#expand').hidden = !document.fullscreenEnabled
  $('#expand').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      $('#expand').hidden = true
    }
  }
  document.onfullscreenchange = () =>
    control(
      $('#expand'),
      document.fullscreenElement ? 'cross' : 'full',
      document.fullscreenElement ? 'Exit full screen' : 'Full screen',
    )
  function complete() {
    const skipFocused = $('#skip') === document.activeElement
    const p = active()
    p.time = stepTime * 3
    p.part = 3
    slot().previous = null
    celebration = 0.01
    renderStatus()
    if (reduceMotion) control($('#motion'), 'play', 'Animate the world')
    chime(60, 64, 67, 72, 76)
    if (skipFocused) $('#show').focus({ preventScroll: true })
  }
  function tick(delta) {
    // A switch of scenery shouldn't make the other teams stop working.
    for (const entry of worlds) {
      const p = entry.project
      if (!p || entry === slot() || p.part === 3) continue
      p.time = Math.min(stepTime * 3, p.time + delta)
      p.part = Math.floor(p.time / stepTime)
      if (p.part === 3) entry.previous = null
    }
    if (!live()) return
    const p = active()
    p.time += delta
    if (p.time >= stepTime * 3) {
      complete()
      return
    }
    const stage = Math.floor(p.time / stepTime)
    if (stage !== p.part) {
      p.part = stage
      chime(60 + stage * 2, 67 + stage * 2)
      renderStatus()
    }
    updateMeter(p)
  }
  $('#skip').onclick = complete
  $('#cancel').onclick = () => {
    slot().project = slot().previous
    slot().previous = null
    renderStatus()
    chime(55)
    $(active() ? '#show' : '#intro [data-add]').focus({ preventScroll: true })
  }
  function frame(now) {
    const delta = Math.min((now - last) / 1000, 0.28)
    if (delta > 0) {
      last = now
      if (!paused && !document.hidden && !dialogOpen()) {
        if (!reduceMotion) elapsed += delta
        tick(delta)
        if (celebration > 0) {
          celebration += delta
          if (celebration > 2.9) celebration = 0
        }
        if (background && (!reduceMotion || live())) repaint()
      }
    }
    requestAnimationFrame(frame)
  }
  locate()
  new ResizeObserver(locate).observe($('#world'))
  new IntersectionObserver(([entry]) => {
    background = entry.isIntersecting
  }).observe($('#world'))
  requestAnimationFrame(frame)
  const menu = $('#menu-btn')
  function nav(open) {
    $('header').classList.toggle('open', open)
    menu.setAttribute('aria-expanded', open)
    menu.innerHTML = ico(open ? 'cross' : 'menu')
  }
  menu.onclick = () => nav(menu.getAttribute('aria-expanded') !== 'true')
  document.addEventListener('click', (e) => {
    if (!e.composedPath().includes(menu) && $('header').classList.contains('open')) nav(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('header').classList.contains('open')) {
      nav(false)
      menu.focus()
    }
  })
  for (const d of all('dialog')) {
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'close icon'
    close.innerHTML = ico('cross')
    close.setAttribute('aria-label', 'Close')
    close.onclick = () => d.close()
    d.prepend(close)
    d.addEventListener('click', (e) => {
      if (e.target !== d) return
      const r = d.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        d.close()
    })
  }
  function open(d) {
    dialogOpen()?.close()
    $(d).showModal()
    $(d).scrollTop = 0
  }

  // The primary button opens a prepared project in one click. No browser file
  // access, account, token or remote model is involved.
  function start(kind, client = 0, member = null) {
    dialogOpen()?.close()
    const tpl = templates[kind]
    const p = {
      kind,
      name: tpl.title,
      rule: slot().remembered[kind] ?? 0,
      first: client,
      member,
      time: 0,
      part: 0,
    }
    slot().previous = live() ? slot().previous : active()
    slot().project = p
    celebration = 0
    motionStop(false)
    Valley.reset()
    renderStatus()
    $('#world').scrollIntoView({ behavior: 'instant' })
    $('#skip').focus({ preventScroll: true })
    chime(60, 67, 72)
  }
  const suggested = () => (active() ? (active().kind + 1) % templates.length : season)
  all('[data-add]').forEach((button) => (button.onclick = () => start(suggested())))
  all('[data-pick]').forEach((button) => (button.onclick = () => open('#start')))
  templates.forEach((tpl, i) => {
    const b = document.createElement('button')
    b.innerHTML =
      '<canvas width="32" height="32"></canvas><span><b>' +
      tpl.title +
      '</b>' +
      tpl.type +
      '</span>' +
      ico('right')
    Projects.picture(b.firstChild, i)
    b.onclick = () => start(i)
    $('#samples').append(b)
  })
  $('#rule').onclick = () => {
    const p = active()
    p.rule = 1 - p.rule
    renderStatus()
    chime(67, 76)
  }
  function inspect(id) {
    focused = id
    const character = Team[id]
    const client = Valley.leads.indexOf(id)
    Valley.icon($('#profile canvas'), id)
    $('#role').textContent = character.title + ' · ' + clients[client < 0 ? id % 3 : client]
    $('#bitname').textContent = character.name
    $('#bio').textContent = character.about
    $('#assign').textContent = live() ? 'Join this project' : 'Add project with ' + character.name
    chime(60 + (id % 6), 67 + (id % 6))
    open('#profile')
  }
  agents.forEach((button, i) => (button.onclick = () => inspect(Valley.leads[i])))
  Valley.controls(repaint, inspect)
  Valley.icon($('#roster canvas'), 0)
  $('#roster').onclick = () => {
    const list = $('#members')
    if (!list.children.length)
      Team.forEach((bit, i) => {
        const b = document.createElement('button')
        b.title = bit.name + ' · ' + bit.title + ' · ' + bit.shape
        b.setAttribute('aria-label', b.title)
        b.innerHTML = '<canvas width="32" height="32"></canvas>'
        Valley.icon(b.firstChild, i)
        b.onclick = () => inspect(i)
        list.append(b)
      })
    open('#directory')
  }
  $('#find').onclick = () => {
    $('#profile').close()
    Valley.find(focused)
  }
  $('#assign').onclick = () => {
    const client = Valley.leads.indexOf(focused)
    if (!live()) start(suggested(), client < 0 ? focused % 3 : client, focused)
    else {
      active().member = focused
      if (client >= 0) active().first = (client + 3 - active().part) % 3
      $('#profile').close()
      Valley.reset()
      renderStatus()
    }
  }
  let cleanResult
  $('#show').onclick = () => {
    const p = active(),
      tpl = templates[p.kind]
    $('#result-name').textContent = p.name
    $('#result-rule').textContent = tpl.rules[p.rule]
    $('#hint').textContent = tpl.hint
    const remember = $('#remember')
    function saved() {
      remember.disabled = true
      remember.textContent = 'Saved in ' + Valley.names[season]
    }
    remember.disabled = false
    remember.textContent = 'Remember rule'
    if (slot().remembered[p.kind] === p.rule) saved()
    remember.onclick = () => {
      slot().remembered[p.kind] = p.rule
      saved()
      chime(72, 76, 79)
    }
    $('#remember-info').textContent =
      'Reuse this rule on the next ' + tpl.type.toLowerCase() + ' in this world until you reload.'
    cleanResult = tpl.render($('#output'), p.rule)
    chime(67, 72)
    open('#result')
  }
  $('#back').onclick = () => $('#result').close()
  $('#result').addEventListener('close', () => {
    cleanResult?.()
    $('#output').replaceChildren()
  })

  const tour = [
    ['setup', 'The same test instruction reaches all three clients.'],
    ['grow', 'A correction in Claude Code becomes a rule on the project map.'],
    ['team', 'Choose a Website team and ask Fizz to check the Friday loaf.'],
    ['review', 'Point at the order button and try the edited sample with two pickup dates.'],
  ]
  const tabs = all('#chapters button')
  $('#again').onclick = () => {
    if (!live()) start(suggested())
  }
  const media = 'media/'
  function chapter(index) {
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', i === index))
    $('#chapters').dataset.description = tabs[index].querySelector('span').textContent
    $('#feature').src = media + 'bakery-' + tour[index][0] + '.gif'
    $('#feature').alt = tour[index][1]
  }
  tabs.forEach((btn, i) => (btn.onclick = () => chapter(i)))
  function poster() {
    const gif = $('#feature'),
      still = $('#still')
    const freeze = reduce.matches && gif.naturalWidth > 0
    if (freeze) {
      still.getContext('2d').drawImage(gif, 0, 0)
      still.setAttribute('aria-label', gif.alt)
    }
    still.hidden = !freeze
    gif.hidden = freeze
  }
  $('#feature').onload = poster
  reduce.addEventListener('change', poster)
  chapter(0)
  const movie = $('video')
  all('[data-film]').forEach(
    (button) =>
      (button.onclick = () => {
        if (!movie.src) movie.src = media + 'fledgent.mp4'
        open('#cinema')
        movie.play().catch(() => {})
      }),
  )
  $('#cinema').onclose = () => movie.pause()
})()
