/** Small parts of the simulated app: elements, icons, Bit, folders, words that appear, numbers that run. */
Fl.ui = (() => {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const beat = (ms) => new Promise((done) => setTimeout(done, calm() ? 0 : ms))

  /** `h('button.btn.small', { onclick }, 'Text', child)`. Everything that is not a function or `on…` is an attribute. */
  function h(tag, props, ...kids) {
    const [name, ...classes] = tag.split('.')
    const el = document.createElement(name || 'div')
    if (classes.length) el.className = classes.join(' ')
    if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
      kids.unshift(props)
      props = null
    }
    for (const [k, v] of Object.entries(props ?? {})) {
      if (v == null || v === false) continue
      if (k.startsWith('on')) el[k] = v
      else if (k === 'style') el.setAttribute('style', v)
      else if (k === 'value') el.value = v
      else el.setAttribute(k, v === true ? '' : v)
    }
    el.append(...kids.flat(9).filter((x) => x != null && x !== false))
    return el
  }
  const from = (html) => {
    const t = document.createElement('template')
    t.innerHTML = html
    return t.content.firstChild
  }
  const icon = (name) => from(`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${Fl.icons[name]}</svg>`)
  const number = (n) => n.toLocaleString('en')

  // ---- Bit, as in the app --------------------------------------------------------------------------------------
  const ink = '#102B22'
  const props = {
    working: `<path d="M29 87H49L57 60H105L96 94H29Z" stroke="currentColor" stroke-width="4"/><path fill="#85F4C0" d="M62 66H98L92 87H56Z"/><path d="M77 70L86 76 77 82 68 76Z"/>`,
    waiting: '<path fill="currentColor" d="M78 0H103V18H95V24H86V13H94V8H86V11H78Z M86 28H95V36H86Z"/>',
    thinking: '<path fill="currentColor" d="M3 7H14V18H3Z M-7 22H3V32H-7Z M-11 37H-3V45H-11Z"/>',
    learning: `<path fill="#A59CFF" stroke="${ink}" stroke-width="5" d="M10 65L48 74 86 65V91L48 101 10 91Z"/><path d="M45 73H51V100H45Z"/><path fill="#FFF5D0" d="M15 68L45 75V81L15 74Z M81 68L51 75V81L81 74Z"/>`,
    searching: `<path stroke="${ink}" stroke-width="10" d="M83 73L101 91"/><circle fill="#85F4C0" stroke="${ink}" stroke-width="7" cx="74" cy="65" r="17"/><path fill="#D5FF67" d="M66 56H74V64H66Z"/>`,
    multitasking: `<path stroke="${ink}" fill="#85F4C0" stroke-width="6" d="M-5 14H19V36H-5Z M77 14H101V36H77Z"/>`,
    launch: '<path fill="currentColor" d="M24 96H34V105H24Z M43 90H53V109H43Z M62 96H72V105H62Z"/>',
    done: '<path d="M70 16L81 27 103 2" fill="none" stroke="currentColor" stroke-width="10"/>',
    party: '<path fill="#8357B8" d="M1 3H10V12H1Z M-8 22H2V32H-8Z M84 4H95V15H84Z M96 26H106V36H96Z M46 -11H55V-2H46Z"/>',
  }
  function bit(scene) {
    const wave = scene === 'wave' || scene === 'waiting'
    return from(`<svg class="bit" viewBox="${scene ? '-16 -16 128 128' : '-2 -2 100 100'}" aria-hidden="true"${scene ? ` data-scene="${scene}"` : ''}>
      <g class="bitBody"><g class="bitLimbs" fill="#7CD7A3"><path class="bitLeft" d="M2 45H18V65H2Z"/>
      <path class="bitRight" d="${wave ? 'M76 48H88V33H102V54H94V62H76Z' : 'M78 45H94V65H78Z'}"/>
      <path class="bitFeet" d="M21 71H38V91H21Z M58 71H75V91H58Z"/></g>
      <g class="bitHead" fill="#D5FF67"><path class="bitSprout" d="M43 30V21H31V16H24V5H40V10H48V6H55V1H72V13H66V19H53V30Z"/>
      <path d="M19 26H77V33H84V68H77V76H19V68H12V33H19Z"/><g fill="${ink}" class="bitFace">
      <g transform="translate(48 50) scale(1.04)"><path d="M-19 -16 -1 0 -19 16 -26 8 -16 0 -26 -8Z"/><path class="bitCursor" d="M4 4H26V14H4Z"/></g></g></g></g>
      ${scene ? `<g class="bitProp" fill="${ink}" color="#D5FF67">${props[scene] ?? ''}</g>` : ''}</svg>`)
  }
  function folder({ small, open, label, scene } = {}) {
    return h(
      'span.obFolder',
      { 'data-small': small, 'data-open': open, 'aria-hidden': 'true' },
      h('span.obBack'),
      scene && h('span.obInside', bit(scene)),
      h('span.obPaper'),
      h('span.obPaper'),
      h('span.obPaper'),
      h('span.obFront', label !== undefined && h('b', label || '…')),
    )
  }
  /** The mark of a harness in its color. */
  const logo = (i) => h('span.clientLogo', { style: '--who:' + Fl.signs.all[i].color }, from(Fl.signs.svg(Fl.signs.all[i])))
  const logos = (list) => h('span.obLogos', { role: 'img', 'aria-label': list.map((i) => Fl.signs.all[i].name).join(', ') }, list.map(logo))

  /** Words that appear as if somebody says them. The box has its full size from the start. */
  function typed(text, delay = 0) {
    const shown = document.createTextNode(''),
      rest = h('span.obUnsaid', text),
      el = h('span', h('span', { 'aria-hidden': 'true' }, shown, rest), h('span.obOnlyRead', text))
    if (calm()) {
      shown.data = text
      rest.textContent = ''
      return el
    }
    let n = -Math.round(delay / 18)
    const timer = setInterval(() => {
      const k = Math.max(0, ++n)
      shown.data = text.slice(0, k)
      rest.textContent = text.slice(k)
      if (n >= text.length || (n > 60 && !el.isConnected)) clearInterval(timer)
    }, 18)
    return el
  }
  /** A number that runs to its new value instead of jumping there. */
  function count(el, to, takes = 600) {
    const from_ = Number(el.dataset.n ?? to)
    el.dataset.n = to
    if (from_ === to || calm()) {
      el.textContent = number(to)
      return
    }
    const began = performance.now(),
      id = (el.running = Symbol())
    const step = (at) => {
      if (el.running !== id) return
      const p = Math.min(1, Math.max(0, at - began) / takes)
      el.textContent = number(Math.round(from_ + (to - from_) * (1 - (1 - p) ** 3)))
      if (p < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  /** A dialog scrolls one screenful at a time, without moving the page behind it.
   * Measure the remaining content without the button so it can disappear at the end. */
  function scrollHint(page) {
    const more = h('button.scroll-more', {
      type: 'button', hidden: true,
      onclick: () => page.scrollBy({ top: page.clientHeight * 0.8, behavior: calm() ? 'instant' : 'smooth' }),
    }, matchMedia('(hover: none)').matches ? 'Swipe up for more' : 'Scroll for more', icon('arrow-up'))
    page.after(more)
    const showMore = () => {
      const left = page.scrollHeight - page.clientHeight - page.scrollTop
      more.hidden = left <= more.offsetHeight + 2
    }
    const observer = new ResizeObserver(() => requestAnimationFrame(showMore))
    const watch = () => {
      observer.disconnect()
      observer.observe(page)
      for (const child of page.children) observer.observe(child)
    }
    new MutationObserver(watch).observe(page, { childList: true })
    watch()
    page.addEventListener('scroll', showMore, { passive: true })
  }
  return { calm, beat, scrollHint, h, from, icon, number, bit, folder, logo, logos, typed, count }
})()
