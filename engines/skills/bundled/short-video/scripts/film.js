/*
 * Pieces for a film about a website or an app. They show the real pictures that capture.mjs took:
 * a window or a phone with a camera, a pointer that clicks, typing, and texts that come and go.
 * Everything is written as attributes in the page, and follows from the time alone.
 */
;(window.pieces ??= []).push(({ main, width, height, problems }) => {
  const shots = window.shots ?? { views: {}, cuts: {}, colors: { back: [], ink: [], accent: [] } }
  const place =
    document.querySelector('script[src$="shots.js"]')?.getAttribute('src') ?? 'shots/shots.js'
  const folder = place.replace(/[^/]*$/, '')
  const shape = main.dataset.shape
  /** An attribute, or its version for the shape that is shown now, such as data-camera-tall. */
  const attr = (el, name) => el.getAttribute(`data-${name}-${shape}`) ?? el.getAttribute('data-' + name)
  const make = (html) => {
    const box = document.createElement('div')
    box.innerHTML = html.trim()
    return box.firstElementChild
  }
  const between = (a, b, x) => a + (b - a) * x
  const part = (x) => Math.min(1, Math.max(0, x))
  /** Fast at first and then a long way to rest, like something with weight. */
  const glide = curve(0.2, 0.75, 0.15, 1)
  const leave = (x) => x * x * x
  function curve(ax, ay, bx, by) {
    const at = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3
    return (x) => {
      if (x <= 0 || x >= 1) return part(x)
      let low = 0,
        high = 1
      for (let i = 0; i < 22; i++) {
        const u = (low + high) / 2
        at(ax, bx, u) < x ? (low = u) : (high = u)
      }
      return at(ay, by, low)
    }
  }
  const luck = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const time = (text, el) => window.reel.when(text, window.reel.startOf(el))
  /** "0 all; 1.2 save 1.8" as a list of words, one list for each step. */
  const steps = (text) =>
    (text ?? '')
      .split(';')
      .map((x) => x.trim().split(/\s+/))
      .filter((x) => x[0])
  /** Takes "at 0.3 0.5" out of a list of words. */
  const pull = (words, name, count) => {
    const i = words.indexOf(name)
    return i < 0
      ? undefined
      : words
          .splice(i, count + 1)
          .slice(1)
          .map(Number)
  }

  // ---------------------------------------------------------------- the look

  const style = document.createElement('style')
  const back = shots.colors.back[0] ?? '#ffffff'
  style.textContent = `
main { --glass: ${back}; }
.screen { position: absolute; left: 0; top: 0; transform-origin: 0 0; --edge: 14px; border-radius: var(--edge);
  box-shadow: 0 0 0 1px #0000001f, 0 3px 6px #0000001c, 0 22px 44px -10px #00000047, 0 70px 110px -30px #00000052; }
.screen .bar { height: 46px; display: flex; align-items: center; gap: 9px; padding: 0 18px; border-radius: var(--edge) var(--edge) 0 0;
  background: color-mix(in srgb, var(--glass) 90%, #6b6b6b); box-shadow: inset 0 -1px #00000018, inset 0 1px #ffffff40; }
.screen .bar i { width: 12px; height: 12px; border-radius: 50%; background: color-mix(in srgb, var(--glass) 62%, #777); }
.screen .bar span::after { content: attr(data-text); }
.screen .bar span { position: absolute; left: 50%; translate: -50% 0; min-width: 340px; padding: 5px 16px; border-radius: 9px; text-align: center;
  font: 500 14px/1.3 'Segoe UI', 'Helvetica Neue', Roboto, sans-serif; letter-spacing: 0; background: color-mix(in srgb, var(--glass) 97%, #888); }
.screen .glass { position: relative; isolation: isolate; overflow: hidden; border-radius: 0 0 var(--edge) var(--edge); background: var(--glass); }
.screen[data-frame='none'] .glass { border-radius: var(--edge); }
.screen .view { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.screen .view img { position: absolute; left: 0; display: block; }
.screen .shine { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: soft-light; }
.screen .veil, .screen .over { position: absolute; left: 0; top: 0; z-index: 2; }
.screen .fresh { position: absolute; z-index: 2; }
.screen .fresh > div { position: absolute; inset: 0; overflow: hidden; }
.screen .hole { position: absolute; box-shadow: 0 0 0 6000px #0b0f14; opacity: 0; }
.screen .lifted { position: absolute; overflow: hidden; }
.screen .pressed { position: absolute; background: #000; opacity: 0; }
.screen .caret { position: absolute; width: 2px; background: currentColor; }
.screen .ring { position: absolute; border-radius: 50%; border: 3px solid var(--accent, #1677ff); opacity: 0; }
.screen .pointer { position: absolute; left: 0; top: 0; transform-origin: 0 0; filter: drop-shadow(0 2px 3px #0006); }
.screen[data-frame='phone'] { --edge: 58px; padding: 12px; background: linear-gradient(135deg, #3a3f45, #0c0e10 22%, #0c0e10 78%, #34393e);
  box-shadow: 0 0 0 1.5px #5b6168, 0 0 0 4px #14171a, 0 30px 60px -12px #00000066, 0 90px 120px -40px #00000066; }
.screen[data-frame='phone'] .glass { border-radius: 46px; }
.screen[data-frame='phone'] .top { height: 46px; background: var(--glass); position: relative; z-index: 1; }
.screen[data-frame='phone'] .top::after { content: ''; position: absolute; left: 50%; top: 15px; width: 15px; height: 15px; translate: -50% 0; border-radius: 50%; background: #08090a; box-shadow: inset 0 0 0 4px #15191d; }
[data-words] .word { display: inline-block; overflow: hidden; vertical-align: top; padding: 0.08em 0.05em 0.14em; margin: -0.08em -0.05em -0.14em; }
[data-words] .word > span { display: inline-block; }
.light { position: absolute; inset: 0; overflow: hidden; background: var(--back); }
.light[data-light='window'] { --wall: color-mix(in oklab, var(--back) 88%, #1c1408); --sun: color-mix(in oklab, var(--back) 52%, #fff6e0); background: linear-gradient(120deg, var(--wall), color-mix(in oklab, var(--wall) 90%, #1c1408)); }
.light > * { position: absolute; }`
  document.head.prepend(style)

  // ---------------------------------------------------------------- behind everything

  const grain = (() => {
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d'),
      next = luck(11)
    canvas.width = canvas.height = 256
    const data = ctx.createImageData(256, 256)
    for (let i = 0; i < data.data.length; i += 4) {
      data.data.fill(next() * 255, i, i + 3)
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
    return `url(${canvas.toDataURL()})`
  })()
  const lights = [...main.querySelectorAll('.light')].map((el) => {
    const kind = attr(el, 'light') ?? 'studio',
      big = Math.max(width, height)
    if (kind === 'window') {
      // The light of a window falls on a wall, with the shadow of a plant in it.
      const pane = (x, y) => `M${x} ${y}l210 -64v250l-210 64z`
      const leaf = (x, y, turn, long) =>
        `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0C${long * 0.3} ${-long * 0.26} ${long * 0.8} ${-long * 0.16} ${long} 0C${long * 0.8} ${long * 0.16} ${long * 0.3} ${long * 0.2} 0 0"/>`
      const next = luck(5)
      const leaves = Array.from({ length: 15 }, (_, i) =>
        leaf(
          700 - i * 9,
          640 - i * 34,
          (i % 2 ? 200 : -28) + next() * 40 - 20 - i * 2,
          120 + next() * 70,
        ),
      )
      el.innerHTML = `<svg viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" style="inset:0;width:100%;height:100%">
        <defs><filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
        <linearGradient id="fade" x1="0" y1="0" x2="1" y2="1"><stop stop-color="var(--sun)"/><stop offset="1" stop-color="var(--sun)" stop-opacity=".35"/></linearGradient>
        <clipPath id="panes"><path d="${pane(330, 190)}${pane(560, 120)}${pane(330, 462)}${pane(560, 392)}"/></clipPath></defs>
        <g filter="url(#soft)" class="fall"><g clip-path="url(#panes)"><rect width="1000" height="800" fill="url(#fade)"/>
        <g class="plant" fill="var(--wall)" opacity=".9">${leaves.join('')}</g></g></g></svg>`
    } else {
      el.innerHTML = `<b style="left:50%;top:-34%;width:${big * 1.1}px;height:${big * 0.75}px;translate:-50% 0;border-radius:50%;background:radial-gradient(closest-side,#ffffff3d,#fff0)"></b>
        <b style="left:0;right:0;bottom:0;height:46%;background:linear-gradient(#0000,#0000002e)"></b>`
    }
    el.append(make('<b class="grain" style="inset:0;opacity:.07;mix-blend-mode:overlay"></b>'))
    el.querySelector('.grain').style.backgroundImage = grain
    return (t) => {
      const fall = el.querySelector('.fall'),
        plant = el.querySelector('.plant')
      if (fall) fall.setAttribute('transform', `translate(${t * 2.4 - 20} ${t * 0.7})`)
      if (plant) plant.setAttribute('transform', `rotate(${Math.sin(t * 0.9) * 1.3} 640 720)`)
      if (!fall) el.firstElementChild.style.marginLeft = Math.sin(t * 0.35) * 60 + 'px'
    }
  })

  // ---------------------------------------------------------------- texts and things that come and go

  for (const el of main.querySelectorAll('[data-words]')) {
    const split = (node) => {
      for (const x of [...node.childNodes])
        if (x.nodeType === 3)
          x.replaceWith(
            ...x.data.split(/(\s+)/).map((word) => {
              if (!word.trim()) return document.createTextNode(word)
              const box = make('<span class="word"><span></span></span>')
              box.firstElementChild.textContent = word
              return box
            }),
          )
        else if (x.nodeType === 1 && x.tagName !== 'BR') split(x)
    }
    split(el)
  }
  /** Where something comes from: right, down, size, turn, blur. */
  const ways = {
    rise: [0, 70, 1, 0, 0],
    drop: [0, -70, 1, 0, 0],
    left: [-240, 0, 1, -3, 5],
    right: [240, 0, 1, 3, 5],
    deep: [0, 40, 0.72, 0, 9],
    grow: [0, 0, 0.6, 0, 0],
    fade: [0, 0, 1, 0, 0],
    none: [0, 0, 1, 0, 0],
  }
  let greets = false
  const moving = [...main.querySelectorAll('[data-in], [data-words]')].map((el) => {
    const words = [...el.querySelectorAll('.word > span')]
    const [kind = 'rise', wait = '0', long] = (attr(el, 'in') ?? 'rise').split(/\s+/)
    if (!ways[kind]) problems.push(`data-in="${kind}": use one of ${Object.keys(ways).join(', ')}.`)
    if (kind === 'none' && !el.closest('section')?.previousElementSibling?.matches('section'))
      greets = true
    const way = ways[kind] ?? ways.fade,
      slow = Number(long ?? 0.55)
    return (t) => {
      const { timed, startOf, length } = window.reel
      const from = kind === 'none' ? -9 : startOf(el) + Number(wait)
      let owner = el
      while (owner && !timed.has(owner)) owner = owner.parentElement
      const to = timed.get(owner)?.to ?? length
      // Texts leave before the cut. Pictures stay until it, unless they have data-out="up".
      const goes = attr(el, 'out') ?? (words.length ? 'up' : 'none')
      const out = goes === 'none' || to > length - 0.05 ? 0 : 0.26
      const gone = out ? leave(part((t - (to - out)) / out)) : 0
      if (words.length) {
        words.forEach((word, i) => {
          const come = glide(part((t - from - i * 0.045) / slow))
          word.style.translate = `0 ${(1 - come) * 115 - gone * 60}%`
        })
        el.style.opacity = 1 - gone
        return
      }
      const come = glide(part((t - from) / slow)),
        [x, y, size, turn, blur] = way
      el.style.translate = `${x * (1 - come)}px ${y * (1 - come) - gone * 46}px`
      // A picture never stands quite still.
      const creep = el.matches('img') ? 1 + Math.max(0, t - from) * 0.009 : 1
      el.style.scale = between(size, 1, come) * (1 - gone * 0.04) * creep
      el.style.rotate = turn * (1 - come) + 'deg'
      el.style.opacity = part((t - from) / (slow * 0.25)) * (1 - gone)
      el.style.filter = blur * (1 - come) > 0.2 ? `blur(${blur * (1 - come)}px)` : ''
    }
  })
  if (moving.length && !greets && main.querySelector(':scope > section [data-words]'))
    problems.push(
      'The first picture has no words yet. Give the first text data-in="none", so that it is there from the start.',
    )
  for (const el of main.querySelectorAll('img[data-cut]')) {
    const cut = shots.cuts[el.dataset.cut]
    if (!cut) {
      problems.push(
        `There is no cut-out "${el.dataset.cut}". There are: ${Object.keys(shots.cuts).join(', ') || 'none'}.`,
      )
      continue
    }
    const zoom = Number(attr(el, 'zoom') ?? 1.8)
    el.src = folder + cut.file
    el.style.width = cut.w * zoom + 'px'
    el.style.borderRadius = cut.radius * zoom + 'px'
  }

  // ---------------------------------------------------------------- the window and the phone

  const arrow =
    '<svg class="pointer" width="26" height="38" viewBox="-1.5 -1.5 16 23"><path d="M0 0V17.4L4.1 13.6 6.8 20 9.6 18.8 6.9 12.6 12.4 12.3Z" fill="#101214" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  const screens = [...main.querySelectorAll('.screen')].map((el) => {
    const first = attr(el, 'view') ?? 'first'
    const usual = shots.views[first]
    if (!usual) {
      problems.push(
        `There is no picture "${first}". There are: ${Object.keys(shots.views).join(', ') || 'none'}. Take it with capture.mjs.`,
      )
      return () => {}
    }
    const frame = (el.dataset.frame ??= usual.frame ?? 'none')
    const W = usual.w,
      H = Math.min(
        usual.h,
        Number(attr(el, 'window') ?? (usual.h > usual.w * 1.2 && frame !== 'phone' ? W * 0.625 : 1e9)),
      )
    const top = frame === 'browser' ? 46 : frame === 'phone' ? 58 : 0,
      side = frame === 'phone' ? 12 : 0
    const outer = [W + side * 2, H + top + side]
    if (usual.dark) el.style.color = '#e9ecef'
    el.style.width = outer[0] + 'px'
    if (frame === 'browser') {
      el.append(make('<div class="bar"><i></i><i></i><i></i><span></span></div>'))
      el.querySelector('.bar span').dataset.text =
        attr(el, 'address') ?? (shots.url ?? '').replace(/^https?:\/\/|\/$/g, '')
    }
    if (frame === 'phone') el.append(make('<div class="top"></div>'))
    const glass = make('<div class="glass"></div>')
    if (frame === 'phone')
      Object.assign(el.querySelector('.top').style, { borderRadius: '46px 46px 0 0' })
    if (frame === 'phone') glass.style.borderRadius = '0 0 46px 46px'
    glass.style.height = H + 'px'
    el.append(glass)
    // One layer for each picture that is used, all of them at the same place.
    const layers = new Map()
    const layer = (name) => {
      if (layers.has(name)) return layers.get(name)
      const view = shots.views[name]
      if (!view) {
        problems.push(
          `There is no picture "${name}". There are: ${Object.keys(shots.views).join(', ')}.`,
        )
        return layers.get(first)
      }
      const box = make('<div class="view"></div>')
      box.style.width = view.w + 'px'
      box.style.height = view.h + 'px'
      for (const tile of view.tiles) {
        const img = make('<img alt="">')
        img.src = folder + tile.file
        img.style.cssText = `top:${tile.y}px;width:${view.w}px;height:${tile.h}px`
        box.append(img)
      }
      glass.append(box)
      layers.set(name, box)
      return box
    }
    layer(first)
    const swaps = steps(attr(el, 'swap')).map((words) => {
      const long = pull(words, 'in', 1)?.[0],
        take = (word) => (words.includes(word) ? words.splice(words.indexOf(word), 2)[1] : undefined)
      const field = take('type'),
        fresh = take('pop')
      const [at, name] = words
      layer(name)
      return {
        at,
        name: layers.has(name) ? name : first,
        field,
        fresh,
        long: long ?? (field ? 1.2 : 0.05),
      }
    })
    /** Parts that are new in a picture arrive one after the other, over the colour behind them. */
    const news = []
    function copy(name, [x, y]) {
      const image = layers.get(name).cloneNode(true)
      image.style.cssText = `display:block;position:absolute;left:${-x}px;top:${-y}px;width:${shots.views[name].w}px`
      return image
    }
    const viewAt = (t) => swaps.findLast((x) => t >= x.start)?.name ?? first
    const find = (name, view) => shots.views[view]?.parts.find((x) => x.id === name)
    /** A place in the page as a box: a name, two names with +, or x,y,w,h. */
    function area(name, view) {
      if (/^[\d.]+(,[\d.]+){3}$/.test(name)) return name.split(',').map(Number)
      const boxes = name.split('+').map((x) => {
        const found = find(x, view) ?? [...layers.keys()].map((v) => find(x, v)).find(Boolean)
        if (!found)
          problems.push(`"${name}" is not in the picture "${view}". The names are in map-${view}.png.`)
        return found?.box ?? [0, 0, W, H]
      })
      const x = Math.min(...boxes.map((b) => b[0])),
        y = Math.min(...boxes.map((b) => b[1]))
      return [
        x,
        y,
        Math.max(...boxes.map((b) => b[0] + b[2])) - x,
        Math.max(...boxes.map((b) => b[1] + b[3])) - y,
      ]
    }

    const hole = make('<div class="hole"></div>'),
      veil = make('<div class="veil"></div>'),
      lifted = make('<div class="lifted"></div>'),
      pressed = make('<div class="pressed"></div>'),
      caret = make('<div class="caret"></div>'),
      shine = make('<div class="shine"></div>'),
      over = make('<div class="over"></div>')
    glass.append(pressed, caret, shine)
    glass.style.overflow = 'hidden'
    const rings = [0, 1].map(() => make('<div class="ring"></div>')),
      pointer = make(arrow)
    for (const x of [veil, over]) Object.assign(x.style, { left: side + 'px', top: top + 'px' })
    veil.append(hole, lifted)
    el.append(veil)
    over.append(...rings, pointer)
    if (attr(el, 'pointer')) el.append(over)

    let camera, mouse, lifts, scrolls, focus
    /** The steps need the times of the scenes, which are known only when the first picture is drawn. */
    function plan() {
      const at = (text) => time(text, el)
      for (const x of swaps) {
        x.start = at(x.at)
        if (x.field && !find(x.field, x.name)?.ink)
          problems.push(
            `"${x.field}" in "${x.name}" has no typed words. Take the picture with --do "type ...".`,
          )
        for (const [i, id] of (x.fresh?.split('+') ?? []).entries()) {
          const box = area(id, x.name),
            found = find(id, x.name)
          const el = make('<div class="fresh"><div></div></div>')
          el.style.cssText = `left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px;background:${found?.under ?? '#fff'}`
          el.firstElementChild.style.borderRadius = (found?.radius ?? 8) + 'px'
          el.firstElementChild.append(copy(x.name, box))
          glass.append(el)
          news.push({ el, start: x.start, at: x.start + 0.1 + i * 0.13, top: box[1] })
        }
      }
      swaps.sort((a, b) => a.start - b.start)
      scrolls = steps(attr(el, 'scroll')).map((words) => {
        const long = pull(words, 'in', 1)?.[0] ?? 0.9,
          start = at(words[0]),
          view = viewAt(start)
        const y = Number.isFinite(Number(words[1]))
          ? Number(words[1])
          : area(words[1], view)[1] - H * 0.12
        return { start, long, y: Math.max(0, Math.min((shots.views[view]?.h ?? H) - H, y)) }
      })
      const fit = Math.min((width * 0.86) / outer[0], (height * 0.8) / outer[1])
      camera = steps(attr(el, 'camera') ?? '0 all').map((words) => {
        const spot = pull(words, 'at', 2) ?? [0.5, 0.5],
          tilt = pull(words, 'tilt', 2) ?? [0, 0],
          long = pull(words, 'in', 1)?.[0] ?? 0.6
        const [when, target = 'all', zoom] = words,
          start = at(when)
        const base = { start, long, ax: spot[0] * width, ay: spot[1] * height, rx: tilt[0], ry: tilt[1] }
        if (target === 'all')
          return { ...base, cx: outer[0] / 2, cy: outer[1] / 2, z: Number(zoom ?? fit) }
        const view = viewAt(start + 0.01),
          [x, y, w, h] = area(target, view)
        const down = y - scrollAt(start + 1)
        const best = Math.min((width * 0.62) / w, (height * 0.6) / h, 2.4)
        const z = Number(zoom ?? Math.max(best, fit))
        const size = find(target.split('+')[0], view)?.size
        // The same measure for every format: 26 pixels when the short side has 1080.
        const least = (Math.min(width, height) / 1080) * 24
        const whole = target.split('+').every((x) => find(x, view)?.kind === 'area')
        if (size && !whole && size * z < least)
          problems.push(
            `The words in "${target}" are ${Math.round(size * z)} px high in the film. Zoom in to at least ${(least / size).toFixed(1)}.`,
          )
        return { ...base, cx: x + w / 2 + side, cy: down + h / 2 + top, z }
      })
      mouse = steps(attr(el, 'pointer')).map((words) => {
        const click = words.includes('click') && !!words.splice(words.indexOf('click'), 1)
        const spot = pull(words, 'at', 2) ?? [0.5, 0.56]
        const [when, target, more] = words,
          start = at(when)
        if (target === 'from' || target === 'to') return { start, edge: more ?? 'right', way: target }
        const box = area(target, viewAt(start - 0.01))
        return { start, click, box, x: box[0] + box[2] * spot[0], y: box[1] + box[3] * spot[1], target }
      })
      mouse.forEach((x, i) => {
        if (!x.edge) return
        const near = mouse[i + (x.way === 'from' ? 1 : -1)] ?? { x: W / 2, y: H / 2 }
        const [dx, dy] = { right: [420, 190], left: [-420, 190], bottom: [130, 420], top: [130, -320] }[
          x.edge
        ] ?? [420, 190]
        Object.assign(x, { x: near.x + dx, y: near.y + dy })
      })
      lifts = steps(attr(el, 'lift')).map((words) => {
        const [when, target, size] = words,
          start = at(when)
        if (target === 'none') return { start }
        return {
          start,
          view: viewAt(start),
          box: area(target, viewAt(start)),
          part: find(target, viewAt(start)),
          size: Number(size ?? 1.14),
        }
      })
      focus = steps(attr(el, 'focus')).map((words) => {
        const start = at(words[0])
        return { start, box: words[1] === 'none' ? undefined : area(words[1], viewAt(start)) }
      })
      for (const [name, list] of Object.entries({ camera, pointer: mouse, lift: lifts, focus }))
        if (list.some((x, i) => i && x.start < list[i - 1].start))
          problems.push(`data-${name}: the times have to go up: ${attr(el, name)}`)
    }
    const scrollAt = (t) => {
      let y = 0
      for (const x of scrolls) if (t >= x.start) y = between(y, x.y, glide(part((t - x.start) / x.long)))
      return y
    }
    const drift = Number(attr(el, 'drift') ?? 0.008)
    /** Holding still would look like a photo, so the camera always creeps a little closer. */
    const held = (c, t) => ({ ...c, z: c.z * (1 + drift * Math.max(0, t - c.start)) })
    function cameraAt(t) {
      let now = held(camera[0], t)
      camera.forEach((c, i) => {
        if (!i || t < c.start) return
        const before = i === 1 ? held(camera[0], c.start) : cameraBefore(i, c.start)
        const next = held(c, t),
          e = glide(part((t - c.start) / c.long))
        // Mixing what is visible, instead of the size, keeps the way straight.
        const w = between(1 / before.z, 1 / next.z, e)
        now = { ...next, z: 1 / w }
        for (const key of ['cx', 'cy', 'ax', 'ay', 'rx', 'ry'])
          now[key] = between(before[key], next[key], e)
      })
      return now
    }
    const cameraBefore = (i, t) => {
      const all = camera
      camera = all.slice(0, i)
      const state = cameraAt(t)
      camera = all
      return state
    }
    const enter = (attr(el, 'enter') ?? 'rise').split(/\s+/)[0],
      out = attr(el, 'leave') ?? 'none'

    return (t) => {
      if (!camera) plan()
      const start = window.reel.startOf(el)
      let owner = el
      while (owner && !window.reel.timed.has(owner)) owner = owner.parentElement
      const end = window.reel.timed.get(owner)?.to ?? window.reel.length
      if (t < start - 0.05 || t > end + 0.05) return
      const c = cameraAt(t),
        scroll = scrollAt(t)

      // Which picture is in the window, and how much of the next one.
      const at = swaps.findLastIndex((x) => t >= x.start),
        swap = swaps[at],
        old = at > 0 ? swaps[at - 1].name : first
      const done = swap ? part((t - swap.start) / swap.long) : 1
      for (const [name, box] of layers) {
        const now = name === (swap?.name ?? first),
          was = swap && done < 1 && name === old
        box.style.display = now || was ? '' : 'none'
        box.style.zIndex = now ? 1 : 0
        box.style.opacity = now && was !== true && swap && !swap.field && done < 1 ? done : 1
        box.style.transform = `translateY(${-scroll}px)`
        box.style.clipPath = ''
      }
      for (const x of news) {
        const e = t - x.at
        x.el.style.display = t >= x.start && e < 0.5 ? '' : 'none'
        x.el.style.top = x.top - scroll + 'px'
        // Grows a little too far and comes back.
        x.el.firstElementChild.style.scale = e < 0 ? 0 : 1 - Math.exp(-e * 11) * Math.cos(e * 17) * 0.5
        x.el.firstElementChild.style.opacity = part(e / 0.07)
      }
      caret.style.display = 'none'
      if (swap?.field && done < 1) {
        const field = find(swap.field, swap.name)
        if (field?.ink) {
          const [x, y, , h] = field.box,
            letters = field.text.length,
            shown = Math.floor(done * letters + 0.001) / letters
          const right = x + field.ink[0] + field.ink[1] * shown
          layers.get(swap.name).style.clipPath = `path("M${x} ${y}H${right}V${y + h}H${x}Z")`
          // The words that were in the field before would shine through behind the typed ones.
          caret.style.cssText += `;display:block;left:${right + 1}px;top:${y - scroll + h * 0.24}px;height:${h * 0.52}px;z-index:3;color:${field.color ?? '#000'};background:${field.color ?? '#000'}`
        }
      }

      // One part comes closer, and the rest steps back.
      const li = lifts.findLastIndex((x) => t >= x.start),
        lift = lifts[li],
        shown = lift?.box ? lift : lifts[li - 1]
      const up = lift?.box
        ? glide(part((t - lift.start) / 0.5))
        : lift
          ? 1 - glide(part((t - lift.start) / 0.3))
          : 0
      lifted.style.display = up > 0.001 && shown?.box ? '' : 'none'
      if (up > 0.001 && shown?.box) {
        const [x, y, w, h] = shown.box,
          size = between(1, shown.size, up)
        if (lifted.dataset.of !== shown.start + '') {
          lifted.dataset.of = shown.start
          lifted.replaceChildren(copy(shown.view, shown.box))
        }
        lifted.style.cssText = `position:absolute;left:${x}px;top:${y - scroll}px;width:${w}px;height:${h}px;border-radius:${shown.part?.radius ?? 10}px;scale:${size};box-shadow:0 ${18 * up}px ${50 * up}px -6px #000a`
      }

      // Everything except one part goes dark, also around the window, and that part stays alive.
      const fi = focus.findLastIndex((x) => t >= x.start),
        light = focus[fi]?.box ?? focus[fi - 1]?.box
      const dark =
        fi < 0
          ? 0
          : focus[fi].box
            ? glide(part((t - focus[fi].start) / 0.45))
            : 1 - glide(part((t - focus[fi].start) / 0.3))
      const around = up > 0.001 ? shown.box : light && dark > 0.001 ? light : undefined
      hole.style.display = around ? '' : 'none'
      if (around) {
        const [x, y, w, h] = around,
          more = up > 0.001 ? 0 : 9
        hole.style.cssText = `left:${x - more}px;top:${y - scroll - more}px;width:${w + more * 2}px;height:${h + more * 2}px;border-radius:14px;opacity:${Math.max(up * 0.66, dark * 0.72)}`
      }

      // The pointer flies in a small arc and is there when its time comes.
      pressed.style.opacity = 0
      if (mouse.length) {
        const i = mouse.findIndex((x) => t < x.start),
          next = i < 0 ? mouse.at(-1) : mouse[i],
          last = i < 0 ? next : (mouse[i - 1] ?? next)
        const far = Math.hypot(next.x - last.x, next.y - last.y),
          long = Math.max(0.3, Math.min(0.75, 0.3 + far / 1500))
        const e = i < 1 ? 1 : glide(part((t - (next.start - long - (next.click ? 0.12 : 0))) / long))
        const bend = Math.sin(e * Math.PI) * far * 0.07
        const px = between(last.x, next.x, e) + (bend * (next.y - last.y)) / (far || 1),
          py = between(last.y, next.y, e) - (bend * (next.x - last.x)) / (far || 1) - scroll
        const click = mouse.findLast((x) => x.click && t >= x.start - 0.09 && t < x.start + 0.6)
        const since = click ? t - click.start : 9
        const press = since < 0 ? part((since + 0.09) / 0.09) : 1 - part(since / 0.18)
        const size = ((Math.min(width, height) / 1080) * 1.5) / c.z
        // Before "from" and after "to" there is no pointer.
        const seen = i === 0 ? next.way !== 'from' : i < 0 ? next.way !== 'to' : last.way !== 'to'
        pointer.style.transform = `translate(${px}px,${py}px) scale(${size * (1 - (click ? press : 0) * 0.16)})`
        pointer.style.opacity = seen ? 1 : 0
        rings.forEach((ring, k) => {
          const x = part((since - k * 0.07) / 0.45),
            r = glide(x) * (k ? 62 : 44) * size
          ring.style.opacity = click && since >= 0 && x > 0 && x < 1 ? (1 - x) * 0.9 : 0
          ring.style.cssText += `;left:${click ? click.x - r : 0}px;top:${click ? click.y - scroll - r : 0}px;width:${r * 2}px;height:${r * 2}px;border-width:${3 * size}px`
        })
        if (click) {
          const [x, y, w, h] = click.box,
            round = find(click.target, viewAt(click.start - 0.01))?.radius ?? 8
          pressed.style.cssText = `z-index:3;left:${x}px;top:${y - scroll}px;width:${w}px;height:${h}px;border-radius:${round}px;opacity:${press * 0.16}`
        }
      }

      // The window itself comes and goes.
      const come = enter === 'none' ? 1 : glide(part((t - start) / 0.7)),
        go = out === 'none' ? 0 : leave(part((t - (end - 0.32)) / 0.32))
      const push = { rise: [0, 0.32], left: [-0.4, 0], right: [0.4, 0], deep: [0, 0.05] }[enter] ?? [
        0, 0,
      ]
      const x = c.ax + push[0] * width * (1 - come),
        y = c.ay + push[1] * height * (1 - come) - (out === 'up' ? go * height * 0.4 : 0)
      const z =
          c.z * (enter === 'deep' ? between(0.7, 1, come) : 1) * (out === 'zoom' ? 1 + go * 0.5 : 1),
        rx = c.rx + (enter === 'rise' ? 16 : 0) * (1 - come)
      el.style.transform = `translate(${x}px,${y}px) perspective(${Math.max(width, height) * 1.5}px) rotateX(${rx}deg) rotateY(${c.ry}deg) scale(${z}) translate(${-c.cx}px,${-c.cy}px)`
      el.style.opacity = part((t - start) / 0.25 + (enter === 'none' ? 1 : 0)) * (1 - go)
      shine.style.cssText = `z-index:6;background:linear-gradient(${115 + c.ry * 1.5}deg,#fff${c.ry || c.rx ? '6' : '0'},#fff0 ${38 + c.ry}%)`
    }
  })

  // ---------------------------------------------------------------- a recording

  /*
   * <div class="footage" data-moves="0 1; @4 1.2 at 40 30; @6 to 300,200,640,360 in 0.6">: how close the picture is
   * and where, in percent of the recording, or a rectangle in its pixels. Without "in" it is a cut.
   */
  const footage = [...main.querySelectorAll('.footage')].map((el) => {
    const film = el.querySelector('video')
    el.style.overflow = 'hidden'
    let keys
    const read = () =>
      steps(attr(el, 'moves') ?? '0 1').map((words) => {
        const box = pull(words, 'to', 0) && words.find((x) => /^[\d.]+(,[\d.]+){3}$/.test(x))
        const [x = 50, y = 50] = pull(words, 'at', 2) ?? [],
          [long = 0] = pull(words, 'in', 1) ?? []
        const key = { t: time(words[0], el), zoom: Number(words[1] ?? 1), x, y, long }
        if (words[1] === 'whole') key.whole = true
        else if (box) key.box = box.split(',').map(Number)
        else if (!(key.zoom >= 1 && key.zoom <= 6)) {
          problems.push(
            `data-moves "${words.join(' ')}": the zoom is between 1 and 6, or it is "whole", or "to x,y,w,h".`,
          )
          key.zoom = 1
        }
        return key
      })
    return (t) => {
      const [w, h] = [film?.videoWidth, film?.videoHeight]
      if (!w) return
      keys ??= read()
      const [W, H] = [el.clientWidth, el.clientHeight],
        cover = Math.max(W / w, H / h)
      const view = ({ zoom, x, y, box, whole }) => {
        if (whole) return [w / 2, h / 2, Math.min(W / w, H / h)]
        let z = cover * zoom,
          cx = (x / 100) * w,
          cy = (y / 100) * h
        if (box) {
          z = Math.max(cover, Math.min(W / box[2], H / box[3]))
          ;[cx, cy] = [box[0] + box[2] / 2, box[1] + box[3] / 2]
        }
        // Never further than the edge of the picture.
        const [a, b] = [W / z / 2, H / z / 2]
        return [Math.min(w - a, Math.max(a, cx)), Math.min(h - b, Math.max(b, cy)), z]
      }
      let now = view(keys[0])
      for (const key of keys.slice(1)) {
        if (t < key.t) break
        const to = view(key),
          e = key.long ? glide(part((t - key.t) / key.long)) : 1
        now = [between(now[0], to[0], e), between(now[1], to[1], e), now[2] * (to[2] / now[2]) ** e]
      }
      const [cx, cy, z] = now
      film.style.cssText += `;position:absolute;left:0;top:0;width:${w}px;height:${h}px;max-width:none;object-fit:fill;transform-origin:0 0;transform:translate(${W / 2 - cx * z}px,${H / 2 - cy * z}px) scale(${z})`
    }
  })

  return (t) => {
    for (const draw of footage) draw(t)
    for (const draw of lights) draw(t)
    for (const draw of screens) draw(t)
    for (const draw of moving) draw(t)
  }
})
