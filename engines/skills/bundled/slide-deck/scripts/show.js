/*
 * Shows a page with slides: one at a time in a browser, all of them below each other for the PDF.
 * Keys: arrows, space, Home, End; F full screen; N notes and clock; P print.
 */
;(() => {
  const main = document.querySelector('main')
  const [width, height] = (main.dataset.size ?? '1920x1080').split('x').map(Number)
  const slides = [...main.querySelectorAll(':scope > section')]
  slides.forEach((s, i) => {
    s.style.cssText += `;position:relative;width:${width}px;height:${height}px;overflow:hidden`
    for (const el of s.querySelectorAll('[data-number]')) el.textContent = i + 1
    for (const el of s.querySelectorAll('.notes')) el.hidden = true
  })
  const css = document.createElement('style')
  css.textContent = `@page{size:${width}px ${height}px;margin:0}@media print{main>section{break-after:page}main>section:last-child{break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`
  document.head.append(css)

  const zoom = (el) => el.getBoundingClientRect().width / (el.offsetWidth || 1e9)
  /** Texts of one slide with their place, for the check. */
  function texts(i) {
    const slide = slides[i],
      base = slide.getBoundingClientRect(),
      walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT),
      found = new Map()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      if (!node.data.trim() || el.closest('.notes, style, script')) continue
      let block = el
      while (block !== slide && getComputedStyle(block).display.startsWith('inline'))
        block = block.parentElement
      const style = getComputedStyle(el),
        range = document.createRange()
      if (style.visibility === 'hidden') continue
      range.selectNodeContents(node)
      const r = range.getBoundingClientRect(),
        old = found.get(block)
      if (r.width < 1) continue
      const box = [r.left - base.left, r.top - base.top, r.right - base.left, r.bottom - base.top]
      const scale = zoom(el)
      const size = parseFloat(style.fontSize) * (scale > 0.2 && scale < 5 ? scale : 1)
      found.set(block, {
        text: ((old?.text ?? '') + ' ' + node.data.trim().replace(/\s+/g, ' ')).trim(),
        size: Math.min(old?.size ?? 1e9, size),
        color: style.color,
        edge:
          el instanceof SVGElement ||
          style.textShadow !== 'none' ||
          (el !== block && !/^rgba\(.*, 0\)$|transparent/.test(style.backgroundColor)),
        minor: !!block.closest('[data-minor]'),
        box: old
          ? [
              Math.min(old.box[0], box[0]),
              Math.min(old.box[1], box[1]),
              Math.max(old.box[2], box[2]),
              Math.max(old.box[3], box[3]),
            ]
          : box,
      })
    }
    return [...found.values()]
  }
  window.deck = {
    width,
    height,
    texts,
    slides: slides.map((s) => ({
      title: s.querySelector('h1, h2, h3')?.textContent.trim().replace(/\s+/g, ' ') ?? '',
      notes: s.querySelector('.notes')?.textContent.trim() ?? '',
    })),
    ready: () =>
      Promise.all([
        document.fonts.ready,
        ...[...document.images].map((img) => img.decode().catch(() => ({ missing: img.src }))),
      ]).then((all) => all.filter((x) => x?.missing).map((x) => x.missing)),
  }
  if (location.hash === '#print') return

  const look = document.createElement('style')
  look.textContent = `@media screen{html{background:#0c0e0f}body{margin:0;height:100vh;overflow:hidden}
main{position:absolute;transform-origin:0 0}main>section{display:none!important}main>section[data-now]{display:var(--deck,block)!important}
[data-step]{transition:opacity .25s}[data-step][data-wait]{opacity:0}}
.deck-notes{position:fixed;inset:auto 0 0;max-height:32vh;overflow:auto;padding:18px 26px;background:#181c1ef2;color:#e8eeee;font:18px/1.5 system-ui;white-space:pre-wrap;display:none;z-index:9}
.deck-notes b{float:right;margin-left:20px;color:#79e2c1;font-variant-numeric:tabular-nums}@media print{.deck-notes{display:none!important}}`
  document.head.append(look)
  const box = document.createElement('div')
  box.className = 'deck-notes'
  document.body.append(box)
  const began = Date.now()
  let now = Math.max(0, Math.min(slides.length - 1, Number(location.hash.slice(1)) - 1 || 0)),
    step = 0
  const steps = () => [...slides[now].querySelectorAll('[data-step]')]
  const fit = () => {
    const scale = Math.min(innerWidth / width, innerHeight / height)
    main.style.transform = `translate(${(innerWidth - width * scale) / 2}px,${(innerHeight - height * scale) / 2}px) scale(${scale})`
  }
  function show() {
    slides.forEach((s, i) => {
      const display = s.dataset.display ?? (s.dataset.display = getComputedStyle(s).display)
      s.style.setProperty('--deck', display === 'none' ? 'block' : display)
      s.toggleAttribute('data-now', i === now)
    })
    steps().forEach((el, i) => el.toggleAttribute('data-wait', i >= step))
    history.replaceState(null, '', '#' + (now + 1))
    clock()
  }
  function clock() {
    const s = Math.floor((Date.now() - began) / 1000)
    box.replaceChildren(
      Object.assign(document.createElement('b'), {
        textContent: `${now + 1} / ${slides.length}   ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
      }),
      window.deck.slides[now].notes || '-',
    )
  }
  function go(by) {
    if (by > 0 && step < steps().length) step++
    else if (by < 0 && step > 0) step--
    else {
      const next = now + by
      if (next < 0 || next >= slides.length) return
      now = next
      step = by > 0 ? 0 : steps().length
    }
    show()
  }
  const keys = {
    ArrowRight: () => go(1),
    ArrowDown: () => go(1),
    PageDown: () => go(1),
    ' ': () => go(1),
    ArrowLeft: () => go(-1),
    ArrowUp: () => go(-1),
    PageUp: () => go(-1),
    Home: () => ((now = step = 0), show()),
    End: () => ((now = slides.length - 1), (step = steps().length), show()),
    f: () =>
      document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen(),
    n: () => (box.style.display = box.style.display === 'block' ? 'none' : 'block'),
    p: () => print(),
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return
    e.preventDefault()
    keys[e.key]()
  })
  addEventListener(
    'click',
    (e) => e.target.closest('a, button, input, video') || go(e.clientX < innerWidth / 4 ? -1 : 1),
  )
  addEventListener('resize', fit)
  setInterval(clock, 1000)
  // The way a slide is laid out has to be known before it is hidden.
  slides.forEach((s) => s.setAttribute('data-now', ''))
  look.disabled = true
  slides.forEach((s) => (s.dataset.display = getComputedStyle(s).display))
  look.disabled = false
  fit()
  show()
})()
