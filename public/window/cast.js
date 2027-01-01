/**
 * The picture that stays through all steps: the project in the middle and around it everybody who works on it.
 * The first three clients work with Fledgent today. After them are others that could be next, and a click lets them join.
 */
Fl.cast = (sky) => {
  const { h, icon, logo, bit, folder, typed, count, beat } = Fl.ui
  const S = Fl.signs.all
  const ask = h('p.obAsk', { 'aria-live': 'polite' }),
    row = h('div.obClients'),
    middle = h('div.obMiddle'),
    el = h('div.obWorld', ask, row, middle)
  const list = []
  let now = { away: true },
    joined = () => {},
    next = 6
  const node = (c) => 'c' + c.sign

  function bubble(say, side, delay = 0) {
    const words = say.lines
      ? h('ul', say.lines.map((x) => h('li', icon('check'), h('span.cut', x))), say.more > 0 && h('li.obMore', `and ${say.more} more`))
      : [say.title && h('b.cut', say.title), typed(say.text ?? '', delay)]
    return h(
      'div.obBubble',
      { 'data-tone': say.tone, 'data-side': side },
      say.newer && h('em.obBadge', 'Newer'),
      h('div.obSay', say.tone === 'good' && !say.lines && say.text && icon('check'), words),
      say.from && h('small.obFrom.cut', { title: say.from }, say.from),
    )
  }
  /** Who has something to say needs more room than an open place. In a narrow window only the first ones have a place. */
  function places() {
    row.style.setProperty('--places', list.length + 1)
    for (const [name, most] of [['--all', 99], ['--some', 6], ['--few', 5]])
      row.style.setProperty(name, list.slice(0, most).map((c) => `minmax(0, ${c.open ? 0.85 : 1.55}fr)`).join(' ') + ' minmax(0, .8fr)')
  }
  function add(sign, open) {
    const c = { sign, open, name: S[sign].name, said: h('div.obSaid'), foot: h('div.obName', { 'data-node': `c${sign}-foot` }) }
    c.plate = open
      ? h('button.obPlate', { type: 'button', 'data-node': node(c), 'aria-label': `${c.name}: let it join`, title: 'Click to let it join', onclick: () => join(c) }, logo(sign))
      : h('div.obPlate', { 'data-node': node(c) }, logo(sign))
    // Where there is hardly any room, the short name is enough.
    c.foot.append(h('b', c.name.startsWith('GitHub ') ? [h('span.obLong', 'GitHub '), c.name.slice(7)] : c.name), ...(open ? [h('small', 'Could be next')] : []))
    const i = list.length
    c.el = h('div.obClient' + (open ? '.obFuture' : ''), { style: `--i:${i}`, 'data-extra': i > 5 ? 2 : i > 4 ? 1 : null }, c.said, c.plate, c.foot)
    list.push(c)
    row.insertBefore(c.el, plus?.el ?? null)
    places()
    return c
  }
  /** Somebody new sits down at the table. It knows everything after one moment. */
  async function join(c) {
    if (!c.open) return
    c.open = false
    c.news = true
    const plate = h('div.obPlate', { 'data-node': node(c) }, logo(c.sign))
    c.plate.replaceWith(plate)
    c.plate = plate
    c.el.classList.remove('obFuture')
    c.foot.querySelector('small')?.remove()
    c.el.dataset.new = ''
    c.el.dataset.link = 'good'
    places()
    sky.burst(plate, 'good', 22)
    links()
    c.said.replaceChildren(bubble({ text: S[c.sign].say, tone: 'good', from: 'Not in Fledgent yet' }))
    if (now.part !== undefined) {
      await sky.run(sky.node('core'), plate, 'good', 9)
      sky.burst(plate, 'good', 8)
      knows(c, now.counts?.[0] ?? 0)
    }
    joined(c)
    await beat(2600)
    if (c.said.isConnected && c.news) {
      c.news = false
      says()
    }
  }
  const plus = (() => {
    const button = h('button.obPlate', { type: 'button', 'aria-label': 'Add one more client', title: 'There is always room for one more', onclick: more }, icon('plus'))
    const cell = h('div.obClient.obFuture.obAdd', { style: '--i:7' }, h('div.obSaid'), button, h('div.obName', h('b', 'One more')))
    row.append(cell)
    return { el: cell, button }
  })()
  function more() {
    const open = list.find((c) => c.open && c.el.offsetWidth)
    if (open) return join(open)
    if (list.length >= 9 || list.some((c) => !c.el.offsetWidth)) {
      plus.button.disabled = true
      plus.el.querySelector('b').textContent = 'And so on …'
      return
    }
    join(add(next++, true))
  }
  for (const i of [0, 1, 2]) add(i, false)
  for (const i of [3, 4, 5]) add(i, true)

  function knows(c, n) {
    let small = c.foot.querySelector('small')
    if (n === undefined) return small?.remove()
    if (!small) c.foot.append((small = h('small', h('span'), h('i', { style: 'font-style:normal' }, ''))))
    count(small.firstChild, n)
    small.lastChild.textContent = n === 1 ? ' thing known' : ' things known'
  }
  function links() {
    const all = {}
    list.forEach((c, i) => {
      const link = c.open ? 'off' : i < 3 ? now.links?.[i] : c.news || now.links?.[0] === 'good' ? 'good' : 'off'
      if (link) all[node(c)] = link
      if (c.open || !link) delete c.el.dataset.link
      else c.el.dataset.link = link
    })
    sky.links = now.away ? {} : all
  }
  function says() {
    list.forEach((c, i) => {
      if (c.open || c.news) return
      const say = i < 3 ? now.says?.[i] : now.extra?.(c, i)
      const key = say ? JSON.stringify(say) : ''
      if (c.key === key) return
      c.key = key
      c.said.replaceChildren(...(say ? [bubble(say, false, i * 140)] : []))
    })
  }
  const ring = h('span.obPart', h('span'), '% ', h('i', 'the same'))
  const core = h('div.obCore', { 'data-node': 'core' })
  let circle, host
  function show(state) {
    now = state
    el.toggleAttribute('data-away', !!state.away)
    el.inert = !!state.away
    if (state.away) {
      links()
      return
    }
    ask.toggleAttribute('data-on', !!state.ask)
    if (ask.textContent !== (state.ask ?? '')) ask.replaceChildren(...(state.ask ? [h('span', state.ask)] : []))
    list.forEach((c, i) => !c.open && knows(c, state.counts && (state.counts[i] ?? state.counts[0])))
    if (state.part === undefined) {
      circle = null
      core.replaceChildren(folder({ small: true, open: true }))
    } else {
      if (!circle) {
        const svg = Fl.ui.from('<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="55"/><circle cx="60" cy="60" r="55" pathLength="100" style="stroke-dashoffset:100"/></svg>')
        circle = svg.lastElementChild
        core.replaceChildren(svg, face, ring)
      }
      requestAnimationFrame(() => circle && (circle.style.strokeDashoffset = 100 - state.part))
      count(ring.firstChild, state.part)
    }
    core.toggleAttribute('data-full', state.glow ?? state.part === 100)
    core.toggleAttribute('data-asks', !!state.links?.includes('ask'))
    const key = state.bit + '|' + (state.hint?.text ?? '') + (state.hint?.title ?? '')
    if (host?.key !== key) {
      host?.el.remove()
      host = state.bit ? { key, el: h('div.obHost', bit(state.bit), state.hint && bubble(state.hint, true)) } : null
      if (host) middle.append(host.el)
    }
    says()
    links()
  }
  const face = h('canvas.avatar', { width: 28, height: 28, 'aria-hidden': 'true' })
  middle.append(core)
  return {
    el, list, show, core,
    /** The figure of the project. */
    set face(i) {
      Fl.bits.face(face, Fl.team[i % Fl.team.length])
    },
    set joined(f) {
      joined = f
    },
    get joined() {
      return list.filter((c) => !c.open)
    },
    reset() {
      row.replaceChildren(plus.el)
      list.length = 0
      next = 6
      plus.button.disabled = false
      plus.el.querySelector('b').textContent = 'One more'
      for (const i of [0, 1, 2]) add(i, false)
      for (const i of [3, 4, 5]) add(i, true)
      core.replaceChildren()
      delete ring.firstChild.dataset.n
      circle = null
      host?.el.remove()
      host = null
      now = { away: true }
    },
  }
}
