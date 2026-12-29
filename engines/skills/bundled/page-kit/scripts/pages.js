/*
 * Shows pages of a fixed size. In a browser: an overview, a click for one page, arrows, G for guides.
 * The script page.mjs uses the same file to measure the pages and to make the final files.
 */
;(() => {
  const main = document.querySelector('main'),
    kind = main.dataset.kind ?? 'print',
    units = { px: 1, mm: 96 / 25.4 }
  const [, w, h, unit = 'px'] = /^([\d.]+)x([\d.]+)(px|mm)?$/.exec(main.dataset.size ?? '1080x1350')
  const px = units[unit],
    width = w * px,
    height = h * px,
    list = [...main.querySelectorAll(':scope > section')]
  const style = (text) => {
    const el = document.createElement('style')
    el.textContent = text
    document.head.append(el)
    return el
  }
  style(`body{margin:0}main>section{position:relative;box-sizing:border-box;flex:none;width:${w}${unit};height:${h}${unit};overflow:clip}
main [data-bleed]{position:absolute;inset:calc(-1*var(--bleed));width:calc(100% + 2*var(--bleed));height:calc(100% + 2*var(--bleed))}
main [data-thread]{position:absolute;top:0;width:${w * list.length}${unit};height:${h}${unit};pointer-events:none}
@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}main>section{break-after:page}main>section:last-child{break-after:auto}.page-bar{display:none}}`)

  // One drawing that runs through all pages: every page shows its own part of it.
  for (const thread of main.querySelectorAll(':scope > [data-thread]')) {
    if (thread instanceof SVGSVGElement) thread.setAttribute('viewBox', `0 0 ${w * list.length} ${h}`)
    list.forEach((page, i) => {
      const part = thread.cloneNode(true)
      part.style.left = `${-i * w}${unit}`
      thread.dataset.thread === 'front' ? page.append(part) : page.prepend(part)
    })
    thread.remove()
  }
  list.forEach((page, i) => {
    for (const el of page.querySelectorAll('[data-number]')) el.textContent = i + 1
    for (const el of page.querySelectorAll('[data-count]')) el.textContent = list.length
  })

  /** Letters as wide as their parent: every line with data-fit gets the size that fills it. */
  function fill() {
    for (const el of main.querySelectorAll('[data-fit]')) {
      el.style.cssText += ';display:block;width:max-content;white-space:nowrap'
      const own = getComputedStyle(el.parentElement),
        room = el.parentElement.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight)
      // Some fonts change their shape with the size, so one step is not exact.
      for (let i = 0; i < 4; i++)
        el.style.fontSize =
          (parseFloat(getComputedStyle(el).fontSize) * room * (Number(el.dataset.fit) || 1)) /
            el.offsetWidth +
          'px'
    }
  }

  let layout, hidden
  /** `trim`: pages below each other in their final size. `bleed`: the same with room for the cut. */
  function set(mode, bleed = 0) {
    layout?.remove()
    document.documentElement.style.setProperty('--bleed', (bleed || 3) + 'mm')
    // A drawing over the whole page counts in the unit of the page, from the corner of the page.
    const over = (bleed || 3) * (unit === 'mm' ? 1 : units.mm)
    for (const el of main.querySelectorAll('svg[data-bleed]'))
      el.setAttribute('viewBox', `${-over} ${-over} ${w * 1 + 2 * over} ${h * 1 + 2 * over}`)
    const page =
      mode === 'bleed'
        ? `calc(${w}${unit} + ${2 * bleed}mm) calc(${h}${unit} + ${2 * bleed}mm)`
        : `${w}${unit} ${h}${unit}`
    layout = style(
      (mode === 'bleed'
        ? `@page{size:${w * 1 + 2 * bleed}mm ${h * 1 + 2 * bleed}mm;margin:0}main>section{width:calc(${w}${unit} + ${2 * bleed}mm);height:calc(${h}${unit} + ${2 * bleed}mm);border:${bleed}mm solid transparent!important;background-origin:border-box!important;overflow-clip-margin:${bleed}mm}`
        : `@page{size:${page};margin:0}`) +
        '@media print{main{display:block!important;transform:none!important}}',
    )
  }

  // ------------------------------------------------------------- measuring, for the check

  const parents = function* (el) {
    for (; el && el !== document.documentElement; el = el.parentElement) yield el
  }
  /** Size and turn of an element on the page, from all its transforms. */
  function turned(el) {
    if (el instanceof SVGElement && el.getScreenCTM) {
      const m = el.getScreenCTM()
      return { scale: Math.hypot(m.a, m.b), turned: Math.abs(m.b) > 0.01 }
    }
    let m = new DOMMatrix()
    for (const x of parents(el)) {
      const own = getComputedStyle(x)
      if (own.transform !== 'none') m = new DOMMatrix(own.transform).multiply(m)
      if (own.rotate !== 'none') m = new DOMMatrix().rotate(parseFloat(own.rotate)).multiply(m)
    }
    return { scale: Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), turned: Math.abs(m.b) > 0.01 }
  }
  const pen = new OffscreenCanvas(8, 8).getContext('2d')
  let marks = 0
  /** The words of a heading, also when its lines are elements of their own. */
  function heading(el) {
    if (!el) return ''
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
      parts = []
    while (walker.nextNode()) parts.push(walker.currentNode.data)
    return parts.join(' ').trim().replace(/\s+/g, ' ')
  }
  /** Every block of text on one page: where its ink is, how large, in which font, on how many lines. */
  function texts(i) {
    const page = list[i],
      base = page.getBoundingClientRect(),
      edge = page.clientLeft,
      walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT),
      found = new Map()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      if (!node.data.trim() || el.closest('style, script, title, desc, defs')) continue
      let block = el
      while (block !== page && getComputedStyle(block).display.startsWith('inline'))
        block = block.parentElement
      if (el instanceof SVGElement) block = el.closest('text')
      const own = getComputedStyle(el),
        range = document.createRange()
      if (own.visibility === 'hidden' || own.fontSize === '0px') continue
      range.selectNodeContents(node)
      const all = [...range.getClientRects()].filter((r) => r.width > 0.5)
      if (!all.length) continue
      const { scale, turned: rotated } = turned(el),
        size = parseFloat(own.fontSize) * scale
      let text = node.data.trim().replace(/\s+/g, ' ')
      if (own.textTransform === 'uppercase') text = text.toUpperCase()
      pen.font = `${own.fontStyle} ${own.fontWeight} ${size}px ${own.fontFamily}`
      const m = pen.measureText(text),
        over = m.fontBoundingBoxAscent - m.actualBoundingBoxAscent,
        under = m.fontBoundingBoxDescent - m.actualBoundingBoxDescent
      const box = [
        Math.min(...all.map((r) => r.left)) - base.left - edge,
        Math.min(...all.map((r) => r.top)) - base.top - edge + (rotated ? 0 : over),
        Math.max(...all.map((r) => r.right)) - base.left - edge,
        Math.max(...all.map((r) => r.bottom)) - base.top - edge - (rotated ? 0 : under),
      ]
      el.dataset.mark ??= ++marks
      // A date such as "08.2016 to 02.2021" that runs into a second line.
      const date =
          /^[^a-z]{0,8}(?:19|20)\d\d\b.{0,24}$|\b(?:19|20)\d\d$/i.test(text) && text.length < 34,
        broken = date && !rotated && all.some((r) => r.top > all[0].top + all[0].height * 0.6)
      const old = found.get(block),
        rows = [
          ...(old?.rows ?? []),
          ...all.map((r) => [r.left, r.right, (r.top + r.bottom) / 2, r.height]),
        ]
      const plain = (x) => /^rgba\(.*, 0\)$|transparent|^none$|^url/.test(x),
        ink = el instanceof SVGElement ? own.fill : own.color
      found.set(block, {
        text: ((old?.text ?? '') + ' ' + text).trim(),
        size: Math.min(old?.size ?? 1e9, size),
        large: Math.max(old?.large ?? 0, size),
        color: ink,
        fonts: [
          ...(old?.fonts ?? []),
          {
            mark: el.dataset.mark,
            family: own.fontFamily,
            weight: Number(own.fontWeight),
            italic: own.fontStyle === 'italic',
            text,
          },
        ],
        // Its background can not be measured from the picture alone.
        edge:
          !!old?.edge ||
          own.textShadow !== 'none' ||
          own.webkitTextStrokeWidth !== '0px' ||
          plain(ink) ||
          [...parents(el)].some((x) => {
            const s = getComputedStyle(x)
            return s.mixBlendMode !== 'normal' || Number(s.opacity) < 0.95 || s.backgroundClip === 'text'
          }),
        rotated: rotated || !!old?.rotated,
        spacing: Math.max(
          old?.spacing ?? 0,
          (parseFloat(own.letterSpacing) || 0) / parseFloat(own.fontSize),
        ),
        broken: old?.broken || (broken ? text : ''),
        minor: !!block.closest('[data-minor]'),
        sample: !!block.closest('[data-sample]'),
        fact: block.closest('[data-fact]')?.dataset.fact ?? null,
        tag: block.closest('h1, h2, h3, h4, li, p')?.tagName ?? block.tagName,
        rows,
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
    return [...found.values()].map(({ rows, ...x }) => {
      const lines = []
      for (const [left, right, middle, high] of rows) {
        const line = lines.find((l) => Math.abs(l.middle - middle) < high * 0.5)
        if (line) ((line.left = Math.min(line.left, left)), (line.right = Math.max(line.right, right)))
        else lines.push({ left, right, middle })
      }
      const wide = lines.map((l) => l.right - l.left)
      return { ...x, lines: lines.length, last: wide.at(-1) / Math.max(...wide) }
    })
  }
  /** Pictures made of pixels: how many they have, and how large they are shown, in CSS pixels. */
  async function images(i) {
    const page = list[i],
      out = []
    const load = (src) =>
      new Promise((ok) => {
        const img = new Image()
        img.onload = () => ok([img.naturalWidth, img.naturalHeight])
        img.onerror = () => ok(null)
        img.src = src
      })
    const drawn = (src) => /\.svg(?:[?#]|$)|^data:image\/svg/i.test(src)
    for (const el of page.querySelectorAll('*')) {
      const r = el.getBoundingClientRect(),
        own = getComputedStyle(el)
      if (r.width < 2 || own.visibility === 'hidden') continue
      const back = own.backgroundImage.match(/url\("(.+?)"\)/)?.[1],
        src = el.currentSrc || el.src || el.href?.baseVal
      const add = (name, have, fit) => {
        if (!have) return
        const sides = [r.width / have[0], r.height / have[1]]
        const zoom =
          fit === 'cover'
            ? Math.max(...sides)
            : fit === 'contain'
              ? Math.min(...sides)
              : Math.max(...sides)
        out.push({
          name: name.startsWith('data:')
            ? 'a picture in the page'
            : decodeURIComponent(name.split('/').at(-1)),
          dpi: 96 / zoom,
          share: (r.width * r.height) / (width * height),
        })
      }
      if (el instanceof HTMLImageElement && !drawn(src))
        add(src, [el.naturalWidth, el.naturalHeight], own.objectFit)
      else if (el instanceof SVGImageElement && !drawn(src)) add(src, await load(src), 'cover')
      else if (el instanceof HTMLCanvasElement) add('a canvas', [el.width, el.height])
      else if (back && !drawn(back)) add(back, await load(back), own.backgroundSize)
    }
    return out
  }
  /** Things that make a page look like every other page made by a machine. */
  function habits(i) {
    const page = list[i],
      out = new Set(),
      all = [page, ...page.querySelectorAll('*')]
    const colour = (text) => {
      const [r, g, b] = (text.match(/[\d.]+/g) ?? []).map((x) => x / 255),
        max = Math.max(r, g, b),
        min = Math.min(r, g, b),
        d = max - min || 1e-9
      const hue =
        60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)
      return { hue, light: (max + min) / 2, rich: max - min }
    }
    const violet = (text) => {
      const c = colour(text)
      return c.hue > 238 && c.hue < 300 && c.rich > 0.3
    }
    for (const el of all) {
      const own = getComputedStyle(el),
        stops = own.backgroundImage.includes('gradient')
          ? own.backgroundImage.match(/rgba?\([^)]+\)/g)
          : null
      const inner = /gradient$/i.test(el.tagName)
        ? [...el.children].map((x) => getComputedStyle(x).stopColor)
        : null
      if ((stops ?? inner)?.some(violet)) out.add('a gradient with violet')
      if (
        el.children.length >= 3 &&
        /grid|flex|block/.test(own.display) &&
        !(el instanceof SVGElement)
      ) {
        const rows = [...el.children].filter((x) => {
          const pictures = [...x.querySelectorAll('svg, img')].filter(
              (p) => p.getBoundingClientRect().width < width * 0.16,
            ),
            words = x.textContent.trim().split(/\s+/).length
          return pictures.length === 1 && words > 1 && words < 30
        })
        if (rows.length >= 3) out.add('a row of small icons with labels')
      }
    }
    const cards = all.filter((el) => {
      const own = getComputedStyle(el)
      return (
        parseFloat(own.borderTopLeftRadius) >= 8 && own.boxShadow !== 'none' && el.textContent.trim()
      )
    })
    if (cards.length >= 3) out.add('text in rounded cards with shadows')
    const back = colour(getComputedStyle(page).backgroundColor),
      title = page.querySelector('h1, h2')
    if (
      back.light > 0.9 &&
      back.rich > 0.02 &&
      back.hue > 25 &&
      back.hue < 62 &&
      title &&
      /georgia|playfair|garamond|times|palatino|fraunces|cormorant|lora|(^|, *)serif/i.test(
        getComputedStyle(title).fontFamily,
      )
    )
      out.add('cream paper with a serif')
    if (/\p{Emoji_Presentation}/u.test(page.textContent)) out.add('emoji as pictures')
    return [...out]
  }

  window.pages = {
    width,
    height,
    unit,
    kind,
    size: [w * 1, h * 1],
    set,
    texts,
    images,
    habits,
    /** Hides the letters, so that a picture shows only what is behind them. */
    hide: (on) => {
      hidden?.remove()
      hidden = on
        ? style(
            '[data-mark]{color:transparent!important;fill:transparent!important;-webkit-text-fill-color:transparent!important}',
          )
        : null
    },
    style: main.dataset.style?.trim() ?? '',
    list: list.map((page) => ({
      file: page.dataset.file ?? '',
      title: heading(page.querySelector('h1, h2, h3')),
    })),
    /** Fonts of the page itself, with the weights that their files have. */
    faces: () =>
      [...document.fonts].map((f) => ({
        family: f.family.replace(/["']/g, ''),
        weight: f.weight,
        style: f.style,
        status: f.status,
      })),
    colours: () =>
      ['--paper', '--ink', '--accent'].map((name) =>
        getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
      ),
    ready: async () => {
      await Promise.all([...document.fonts].map((f) => f.load().catch(() => 0)))
      fill()
      const all = await Promise.all([...document.images].map((img) => img.decode().catch(() => img.src)))
      return all.filter(Boolean)
    },
  }
  set('trim')
  fill()
  document.fonts.ready.then(fill)
  if (location.hash === '#plain') return

  // ------------------------------------------------------------- looking at the pages in a browser
  // Hidden pages stay in the layout: filters and gradients of one page may be used by another.

  const words = document.documentElement.lang.startsWith('vi')
    ? { all: 'Tất cả', guides: 'Đường canh lề' }
    : { all: 'All pages', guides: 'Guides' }
  const safe = kind === 'print' ? 5 * units.mm : kind === 'story' ? 250 : kind === 'social' ? 120 : 0
  style(`@media screen{html{background:#3b3e42}body{min-height:100vh}
main{display:grid;transform-origin:0 0;position:absolute}main>section{cursor:zoom-in}main>section[data-now]{cursor:zoom-out}main[data-one]>section:not([data-now]){position:absolute!important;inset:0 auto auto 0!important;visibility:hidden!important;pointer-events:none}
main[data-guides]>section::after{content:'';position:absolute;inset:${kind === 'story' ? `${safe}px 60px` : kind === 'social' ? '60px' : safe + 'px'};outline:max(2px,.3cqw) dashed #ff2f7d;pointer-events:none;z-index:9999}${kind === 'social' ? 'main[data-guides]>section:first-child::after{inset:120px}' : ''}
.page-bar{position:fixed;left:50%;bottom:16px;translate:-50%;display:flex;gap:4px;padding:5px;border-radius:99px;background:#17191be8;z-index:9}
.page-bar button{min-width:44px;height:38px;padding:0 14px;border:0;border-radius:99px;background:none;color:#eef1f1;font:600 14px system-ui;white-space:nowrap;cursor:pointer}.page-bar button:hover,.page-bar button[aria-pressed=true]{background:#ffffff26}}`)
  let one = null
  function fit() {
    const gap = width * 0.05,
      count = one === null ? list.length : 1,
      room = [document.documentElement.clientWidth - 32, innerHeight - 96]
    let columns = 1
    // As many pages in a row as give the largest picture without scrolling, but never too small.
    if (one === null && innerWidth > 640) {
      const size = (n) =>
        Math.min(
          room[0] / (n * width + (n - 1) * gap),
          room[1] / (Math.ceil(count / n) * (height + gap)),
        )
      for (let n = 2; n <= count; n++) if (size(n) > size(columns)) columns = n
    }
    const rows = Math.ceil(count / columns),
      across = columns * width + (columns - 1) * gap,
      high = rows * height + (rows - 1) * gap
    const scale = Math.max(
      Math.min(room[0] / across, one === null && innerWidth <= 640 ? 9 : room[1] / high),
      Math.min(240, room[0]) / width,
    )
    main.style.cssText += `;gap:${gap}px;grid-template-columns:repeat(${columns},${width}px);width:${across}px;left:${Math.max(16, (room[0] + 32 - across * scale) / 2)}px;top:${Math.max(20, (innerHeight - 60 - high * scale) / 2)}px;transform:scale(${scale})`
    document.body.style.height = high * scale + 100 + 'px'
  }
  function open(i) {
    one = i === null ? null : Math.max(0, Math.min(list.length - 1, i))
    main.toggleAttribute('data-one', one !== null)
    list.forEach((page, k) => page.toggleAttribute('data-now', k === one))
    fit()
    if (one !== null) scrollTo(0, 0)
  }
  const guides = () => {
    const on = main.toggleAttribute('data-guides')
    bar.lastChild?.setAttribute('aria-pressed', on)
  }
  const bar = document.createElement('nav')
  bar.className = 'page-bar'
  const button = (text, label, act) => {
    const b = document.createElement('button')
    b.textContent = text
    b.setAttribute('aria-label', label)
    b.onclick = act
    bar.append(b)
  }
  if (list.length > 1) {
    button('←', '←', () => open((one ?? list.length) - 1))
    button(words.all, words.all, () => open(null))
    button('→', '→', () => open((one ?? -1) + 1))
  }
  if (safe) button(words.guides, words.guides, guides)
  if (bar.children.length) document.body.append(bar)
  list.forEach((page, i) =>
    page.addEventListener('click', (e) => e.target.closest('a') || open(one === null ? i : null)),
  )
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowRight') open((one ?? -1) + 1)
    else if (e.key === 'ArrowLeft') open((one ?? list.length) - 1)
    else if (e.key === 'Escape') open(null)
    else if (e.key === 'g') guides()
  })
  addEventListener('resize', fit)
  open(null)
})()
