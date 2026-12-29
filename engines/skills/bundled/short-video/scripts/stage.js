/*
 * Runs a video that is written as a web page. Every picture follows from the time alone, so the
 * player shows exactly what the renderer writes into the file.
 */
;(() => {
  const main = document.querySelector('main')
  // The same page can be shown in another format: `#size=1080x1920` in the address.
  const other = location.hash.match(/size=(\d+x\d+)/)?.[1]
  const [width, height] = (other ?? main.dataset.size ?? '1080x1920').split('x').map(Number)
  if (other) Object.assign(main.style, { width: width + 'px', height: height + 'px' })
  main.dataset.shape = height > width * 1.05 ? 'tall' : width > height * 1.05 ? 'wide' : 'square'
  const number = (text) => (text === undefined || text === '' ? undefined : Number(text))
  /** What is wrong with the page itself. The check prints it. */
  const problems = []
  // Pieces such as film.js build their elements now, and give a function that draws a moment.
  const pieces = (window.pieces ?? []).map((make) => make({ main, width, height, problems }))
  const lines = window.voice ?? []
  /** A recording that cut.mjs has cut: which parts stay, and what is said when. */
  const cut = window.cut
  /** Elements with a time of their own, by element: when they come and go in the whole video. */
  const timed = new Map()
  const scenes = [...main.querySelectorAll(':scope > section')]
  /** Everything that is said, in order. Lines without a voice yet have an estimated length. */
  const says = []
  let end = 0
  scenes.forEach((el, i) => {
    const from = Math.max(0, end - (number(el.dataset.overlap) ?? 0))
    let length = number(el.dataset.length) ?? 0,
      at = from + 0.1
    for (const [part, x] of [el, ...el.querySelectorAll('[data-say]')].entries()) {
      if (!x.dataset.say) continue
      const text = x.dataset.say
      const made = lines.find((l) => l.scene === i && (l.part ?? 0) === part && l.text === text)
      const line = made ?? { scene: i, part, text, length: text.split(/\s+/).length / 2.5 }
      if (part) {
        if (x.dataset.from !== undefined) at = from + Number(x.dataset.from)
        else if (says.at(-1)?.scene === i) at += number(x.dataset.gap) ?? 0.25
      }
      const { who, voice, pitch, speed } = x.dataset
      says.push(Object.assign(line, { from: at, who, voice, pitch, speed, made: !!made }))
      at += line.length
      if (made || part) length = Math.max(length, at - from + 0.25)
    }
    if (cut && el.hasAttribute('data-cut')) length = cut.length
    end = from + (length || 3)
    timed.set(el, { from, to: end })
  })
  const length = number(main.dataset.length) ?? end
  const cutScene = cut && scenes.find((el) => el.hasAttribute('data-cut'))
  const cutFrom = cutScene ? timed.get(cutScene).from : 0
  /** Everything that can be named with @: its number, its time and its words. */
  const spoken = [
    ...says.map((x, i) => ({
      n: i + 1,
      from: x.from,
      to: x.from + x.length,
      text: x.text,
      made: x.made,
    })),
    ...(cutScene ? cut.lines : []).map((x) => ({
      ...x,
      made: true,
      from: x.from + cutFrom,
      to: x.to + cutFrom,
      words: x.words.map(([text, from, to]) => ({ text, from: from + cutFrom, to: to + cutFrom })),
    })),
  ]
  const bare = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  /**
   * A moment as text: seconds from `base`, or a spoken line: `@3` is its start, `@3.end` its end,
   * `@3:map` the word "map" in it. `+0.5` or `-0.5` may follow.
   */
  function when(text, base = 0) {
    const m = String(text).match(/^@(\d+)(\.end|:[^+]+?)?([+-][\d.]+)?$/)
    if (!m) {
      if (Number.isFinite(Number(text))) return base + Number(text)
      problems.push(`"${text}" is not a time. Write seconds, or a line such as @3 or @3:word.`)
      return base
    }
    const line = spoken.findLast((x) => x.n === Number(m[1]))
    if (!line) {
      problems.push(`${text}: there is no spoken line ${m[1]}.`)
      return base
    }
    let at = m[2] === '.end' ? line.to : line.from
    if (m[2]?.startsWith(':')) {
      const words = line.words ?? line.text.split(/\s+/).map((text) => ({ text }))
      const i = words.findIndex((x) => bare(x.text) === bare(m[2]))
      if (i < 0) problems.push(`${text}: the line does not have this word.`)
      else if (line.words) at = words[i].from
      else {
        const before = words.slice(0, i).reduce((n, x) => n + x.text.length + 1, 0)
        at += ((line.to - line.from) * before) / (line.text.length + 1)
      }
    }
    return at + Number(m[3] ?? 0)
  }
  const startOf = (el) => {
    for (let x = el; x; x = x.parentElement) if (timed.has(x)) return timed.get(x).from
    return 0
  }
  for (const el of main.querySelectorAll('[data-from], [data-to]')) {
    if (timed.has(el) || el.matches('audio, [data-sound]')) continue
    const base = startOf(el.parentElement),
      last = el.closest('section') ? timed.get(el.closest('section')).to : length
    timed.set(el, {
      from: when(el.dataset.from ?? 0, base),
      to: el.dataset.to === undefined ? last : when(el.dataset.to, base),
    })
  }

  // Captions come from the spoken lines, a few words at a time.
  const box = main.querySelector('.captions'),
    most = number(box?.getAttribute('data-chars-' + main.dataset.shape) ?? box?.dataset.chars) ?? 24
  const groups = []
  for (const line of says.filter((x) => x.made)) {
    const parts = []
    for (const word of line.text.split(/\s+/)) {
      const last = parts.at(-1)
      const full = last && (last.length >= most / 4.8 || last.join(' ').length + word.length > most)
      if (!last || full || /[.,!?…:;]$/.test(last.at(-1))) parts.push([word])
      else last.push(word)
    }
    const all = parts.reduce((n, p) => n + p.join(' ').length + 2, 0)
    let at = line.from
    for (const words of parts) {
      const text = words.join(' '),
        from = at
      at += ((text.length + 2) / all) * line.length
      const starts = words.map((_, i) => from + ((at - from) * i) / words.length)
      groups.push({ text, words, starts, from, to: at, who: line.who })
    }
  }
  // A recording knows when each word is said.
  for (const line of cutScene ? spoken.filter((x) => x.words) : []) {
    let last
    for (const { text, from, to } of line.words) {
      const full = last && (last.words.length >= most / 4.8 || last.text.length + text.length > most)
      if (!last || full || /[.,!?…:;]$/.test(last.text) || from - last.end > 0.6)
        groups.push((last = { text, words: [text], starts: [from], from, who: line.who }))
      else {
        last.text += ' ' + text
        last.words.push(text)
        last.starts.push(from)
      }
      last.end = to
    }
  }
  groups.forEach((g, i) => (g.to ??= Math.min(groups[i + 1]?.from ?? 1e9, g.end + 0.45)))
  let shown
  function caption(t) {
    if (!box) return
    const now = groups.find((g) => t >= g.from && t < g.to)
    if (now !== shown) {
      shown = now
      box.dataset.who = now?.who ?? ''
      box.replaceChildren(
        ...(now?.words ?? []).map((word) => {
          const el = document.createElement('span')
          el.textContent = word
          return el
        }),
      )
    }
    if (!now) return
    const word = now.starts.findLastIndex((from) => t >= from)
    ;[...box.children].forEach((el, i) => el.toggleAttribute('data-now', i === word))
  }

  // Held in a list, because a browser forgets an animation once it is over.
  const moves = document.getAnimations().map((a) => {
    a.pause()
    return [a, startOf(a.effect.target)]
  })
  const films = [...main.querySelectorAll('video')].map((el) => {
    el.muted = true
    el.preload = 'auto'
    return [el, startOf(el), number(el.dataset.begin) ?? 0]
  })
  /** The second of the recording that belongs to a second of the cut. */
  function original(t) {
    const part = cut.parts.findLast((p) => t >= p.at) ?? cut.parts[0]
    return Math.min(part.to - 0.02, part.from + Math.max(0, t - part.at) * (part.rate ?? 1))
  }
  const drawings = [...main.querySelectorAll('svg')].filter((el) =>
    el.querySelector('animate, animateTransform, animateMotion, set'),
  )
  drawings.forEach((el) => el.pauseAnimations())

  /** Shows one moment. While the player runs, films play by themselves and are only corrected. */
  async function seek(t, live) {
    for (const [el, { from, to }] of timed) el.style.visibility = t >= from && t < to ? '' : 'hidden'
    for (const [a, from] of moves) a.currentTime = (t - from) * 1000
    for (const el of drawings) el.setCurrentTime(Math.max(0, t - startOf(el)))
    caption(t)
    for (const draw of pieces) await draw?.(t)
    await window.frame?.(t)
    await Promise.all(
      films.map(([el, from, begin]) => {
        const at = el.hasAttribute('data-cut') && cut ? original(t - from) : t - from + begin
        const to = Math.max(0, Math.min(at, (el.duration || 1e9) - 0.05))
        const hidden = getComputedStyle(el).visibility === 'hidden'
        if (live && !hidden) {
          if (el.paused) el.play().catch(() => {})
          if (Math.abs(el.currentTime - to) < 0.12) return
        } else if (!el.paused) el.pause()
        if (hidden || Math.abs(el.currentTime - to) < 0.004) return
        return new Promise((ok) => {
          el.addEventListener('seeked', ok, { once: true })
          setTimeout(ok, 4000)
          el.currentTime = to
        })
      }),
    )
  }

  /** Everything that can be heard: files with their time and volume, and the built-in sounds. */
  const files = [...main.querySelectorAll('audio')].map((el) => {
    const from = startOf(el) + (number(el.dataset.from) ?? 0)
    return {
      src: el.getAttribute('src'),
      from,
      begin: number(el.dataset.begin) ?? 0,
      to: el.dataset.to === undefined ? length : startOf(el) + number(el.dataset.to),
      volume: number(el.dataset.volume) ?? 1,
      music: el.hasAttribute('data-music'),
    }
  })
  for (const line of says)
    if (line.made)
      files.push({ src: line.src, from: line.from, begin: 0, to: length, volume: 1, voice: true })
  if (cutScene)
    files.push({ src: cut.sound, from: cutFrom, begin: 0, to: length, volume: 1, voice: true })
  for (const [el, from, begin] of films)
    if (el.hasAttribute('data-sound-on'))
      files.push({
        src: el.getAttribute('src'),
        from,
        begin,
        to: timed.get(el)?.to ?? timed.get(el.closest('section'))?.to ?? length,
        volume: number(el.dataset.volume) ?? 1,
      })
  const sounds = [...main.querySelectorAll('[data-sound]')].flatMap((el) => {
    const base = startOf(el)
    return el.dataset.sound.split(/\s+/).map((item) => {
      const [kind, at] = item.split('@')
      return { kind, from: when(at ?? 0, base), volume: number(el.dataset.volume) ?? 0.5 }
    })
  })

  /** Short sounds made from noise and tones, so there is nothing to license. */
  const makers = {
    pop: (t) => Math.sin(2 * Math.PI * (420 * t + 900 * t * t)) * Math.exp(-t * 38),
    click: (t) =>
      (noise() * 0.6 + Math.sin(2 * Math.PI * 2600 * t)) * Math.exp(-t * 420) * 0.8 +
      (t > 0.07
        ? (noise() * 0.5 + Math.sin(2 * Math.PI * 1900 * t)) * Math.exp(-(t - 0.07) * 480) * 0.5
        : 0),
    key: (t) => (noise() * 0.7 + Math.sin(2 * Math.PI * 900 * t) * 0.4) * Math.exp(-t * 260) * 0.5,
    step: (t) =>
      (noise() * 0.3 + Math.sin(2 * Math.PI * (120 * t - 260 * t * t))) * Math.exp(-t * 55) * 0.7,
    tick: (t) => Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t * 130) * 0.7,
    hit: (t) =>
      Math.sin(2 * Math.PI * (52 * t + 9 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 7) +
      noise() * Math.exp(-t * 60) * 0.35,
    whoosh: (t, state) => {
      const part = t / 0.55,
        open = 0.03 + 0.3 * Math.sin(Math.PI * Math.min(1, part)) ** 2
      state.low = (state.low ?? 0) + open * (noise() - (state.low ?? 0))
      return state.low * Math.sin(Math.PI * Math.min(1, part)) ** 2 * 1.5
    },
    rise: (t) => Math.sin(2 * Math.PI * (180 * t + 260 * t * t)) * Math.min(1, t) ** 2 * 0.5,
  }
  const lasts = {
    pop: 0.16,
    click: 0.14,
    key: 0.03,
    step: 0.1,
    tick: 0.06,
    hit: 0.7,
    whoosh: 0.55,
    rise: 1,
  }
  let seed = 7
  const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1
  function synth(ctx, kind) {
    if (!makers[kind]) throw Error('There is no sound called ' + kind)
    const rate = ctx.sampleRate,
      buffer = ctx.createBuffer(1, Math.ceil(lasts[kind] * rate), rate),
      data = buffer.getChannelData(0),
      state = {}
    for (let i = 0; i < data.length; i++)
      data[i] = makers[kind](i / rate, state) * Math.min(1, (data.length - i) / 200)
    return buffer
  }
  /** Puts all sounds on one track. `read` gives the bytes of a file. */
  async function mix(ctx, read) {
    const talk = spoken.filter((x) => x.made)
    const known = new Map()
    for (const f of files) {
      if (!known.has(f.src)) known.set(f.src, await ctx.decodeAudioData(await read(f.src)))
      const buffer = known.get(f.src)
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: f.music }),
        gain = new GainNode(ctx, { gain: f.volume })
      const to = Math.min(length, f.to)
      if (f.music) {
        // Music steps back while somebody speaks, and ends softly.
        for (const x of talk) {
          gain.gain.setTargetAtTime(f.volume * 0.35, Math.max(0, x.from - 0.15), 0.08)
          gain.gain.setTargetAtTime(f.volume, x.to, 0.25)
        }
        gain.gain.setTargetAtTime(0, Math.max(0, to - 0.9), 0.25)
      }
      source.connect(gain).connect(ctx.destination)
      source.start(f.from, f.begin)
      source.stop(to)
    }
    for (const s of sounds) {
      const source = new AudioBufferSourceNode(ctx, { buffer: synth(ctx, s.kind) })
      source.connect(new GainNode(ctx, { gain: s.volume })).connect(ctx.destination)
      source.start(Math.max(0, s.from))
    }
  }

  const zones = {
    tiktok: [120, 240, 960, 1260, 780],
    reels: [65, 269, 1015, 1248, 1015],
    shorts: [48, 288, 888, 1248, 888],
    all: [120, 288, 888, 1248, 780],
  }
  /** Every piece of text that can be seen now, with its place, size and colour. */
  function texts() {
    const found = new Map(),
      walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim() || node.parentElement.closest('style, script')) continue
      let block = node.parentElement
      while (block !== main && getComputedStyle(block).display.startsWith('inline'))
        block = block.parentElement
      const style = getComputedStyle(node.parentElement)
      if (style.visibility === 'hidden') continue
      let opacity = 1
      for (let el = node.parentElement; el !== document.body; el = el.parentElement)
        opacity *= Number(getComputedStyle(el).opacity)
      if (opacity < 0.35) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const r = range.getBoundingClientRect()
      if (r.width < 1) continue
      const scale =
        node.parentElement.getBoundingClientRect().height / (node.parentElement.offsetHeight || 1e9)
      const old = found.get(block)
      const size = parseFloat(style.fontSize) * (scale > 0.2 && scale < 5 ? scale : 1)
      found.set(block, {
        text: ((old?.text ?? '') + ' ' + node.data.trim().replace(/\s+/g, ' ')).trim(),
        size: Math.min(old?.size ?? 1e9, size),
        color: style.color,
        // An outline, a shadow or a colour of its own behind it keeps text readable on any picture.
        edge:
          style.textShadow !== 'none' ||
          parseFloat(style.webkitTextStrokeWidth) > 0 ||
          (node.parentElement !== block && !/^rgba\(.*, 0\)$|transparent/.test(style.backgroundColor)),
        free: !!block.closest('[data-free]'),
        caption: !!block.closest('.captions'),
        opacity,
        box: old
          ? [
              Math.min(old.box[0], r.left),
              Math.min(old.box[1], r.top),
              Math.max(old.box[2], r.right),
              Math.max(old.box[3], r.bottom),
            ]
          : [r.left, r.top, r.right, r.bottom],
      })
    }
    return [...found.values()]
  }

  window.reel = {
    width,
    height,
    length,
    seek,
    mix,
    texts,
    zones,
    groups,
    files,
    sounds,
    problems,
    when,
    startOf,
    timed,
    says,
    spoken,
    scenes: scenes.map((el) => ({
      id: el.id,
      cut: el === cutScene,
      say: el.dataset.say,
      ...timed.get(el),
    })),
    /** What a picture needs before it can be shown. */
    ready: () =>
      Promise.all([
        document.fonts.ready,
        ...[...document.images].map((img) => img.decode().catch(() => ({ missing: img.src }))),
        ...films.map(
          ([el]) =>
            new Promise((ok) => {
              if (el.readyState >= 2) return ok()
              el.addEventListener('loadeddata', () => ok(), { once: true })
              el.addEventListener('error', () => ok({ missing: el.src }), { once: true })
              el.load()
            }),
        ),
      ]).then((all) => all.filter((x) => x?.missing).map((x) => x.missing)),
  }
  seek(0)
  if (!location.hash.startsWith('#render')) player()

  function player() {
    const bar = document.createElement('div')
    bar.innerHTML =
      '<button>▶</button><input type="range" min="0" step="0.01"><output></output><label><input type="checkbox">Buttons of the apps</label>'
    const css = document.createElement('style')
    css.textContent = `html{background:#101213!important;overflow:hidden}body{margin:0!important}
main{position:absolute!important;transform-origin:0 0}
.reel-bar{position:fixed;inset:auto 0 0;display:flex;gap:14px;align-items:center;padding:12px 18px;background:#181c1e;color:#e8eeee;font:14px system-ui;z-index:9}
.reel-bar button{width:40px;height:34px;border:0;border-radius:8px;background:#79e2c1;color:#0b2a22;font-size:15px;cursor:pointer}
.reel-bar input[type=range]{flex:1;accent-color:#79e2c1}.reel-bar label{display:flex;gap:6px;align-items:center}
.reel-zone{position:absolute;inset:0;pointer-events:none;display:none;z-index:8;background:#ff5a4d40}`
    bar.className = 'reel-bar'
    const zone = document.createElement('div'),
      [x, y, right, bottom, narrow] = zones.all
    zone.className = 'reel-zone'
    zone.style.clipPath = `path(evenodd,"M0 0H${width}V${height}H0ZM${x} ${y}H${right}V840H${narrow}V${bottom}H${x}Z")`
    document.head.append(css)
    main.append(zone)
    document.body.append(bar)
    const [button, range, check] = [bar.querySelector('button'), ...bar.querySelectorAll('input')]
    const clock = bar.querySelector('output')
    range.max = length
    const fit = () => {
      const scale = Math.min(innerWidth / width, (innerHeight - 58) / height)
      main.style.transform = `translate(${(innerWidth - width * scale) / 2}px,0) scale(${scale})`
    }
    addEventListener('resize', fit)
    fit()
    if (height > width) check.onchange = () => (zone.style.display = check.checked ? 'block' : 'none')
    else check.parentElement.remove()
    const heard = files.map((f) =>
      Object.assign(new Audio(f.src), { volume: Math.min(1, f.volume), loop: f.music }),
    )
    let at = 0,
      since,
      ctx
    const show = () => {
      range.value = at
      clock.textContent = at.toFixed(1) + ' / ' + length.toFixed(1) + ' s'
      return seek(at, since !== undefined)
    }
    const stop = () => {
      since = undefined
      button.textContent = '▶'
      heard.forEach((a) => a.pause())
      seek(at)
    }
    async function tick() {
      if (since === undefined) return
      const before = at
      at = (performance.now() - since) / 1000
      if (at >= length) {
        at = 0
        stop()
        return show()
      }
      files.forEach((f, i) => {
        if (at >= f.from && at < f.to && heard[i].paused && !heard[i].ended) {
          heard[i].currentTime = at - f.from + f.begin
          heard[i].play().catch(() => {})
        }
      })
      for (const s of sounds)
        if (s.from >= before && s.from < at) {
          const source = new AudioBufferSourceNode(ctx, { buffer: synth(ctx, s.kind) })
          source.connect(new GainNode(ctx, { gain: s.volume })).connect(ctx.destination)
          source.start()
        }
      await show()
      requestAnimationFrame(tick)
    }
    button.onclick = () => {
      if (since !== undefined) return stop()
      ctx ??= new AudioContext()
      since = performance.now() - at * 1000
      button.textContent = '❚❚'
      tick()
    }
    range.oninput = () => {
      stop()
      at = Number(range.value)
      show()
    }
    addEventListener('keydown', (e) => {
      if (e.key !== ' ' || e.target === button) return
      e.preventDefault()
      button.click()
    })
    show()
  }
})()
