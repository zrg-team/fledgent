/** What the Bits say, and the names that hang in the air. Both are normal text on top of the picture. */
Fl.talk = (layer, where) => {
  const bubbles = [],
    labels = new Map()
  const make = (cls, sign, text) => {
    const el = document.createElement('div')
    el.className = cls
    if (sign != null) {
      const s = Fl.signs.all[sign]
      el.style.setProperty('--ink', s.color)
      const icon = Fl.signs.canvasOf(s, 44)
      icon.setAttribute('aria-hidden', 'true')
      el.append(icon)
    }
    const span = document.createElement('span')
    span.textContent = text
    el.append(span)
    layer.append(el)
    return el
  }
  /** `at` is a place, or a function for somebody who moves. Two bubbles never cover each other. */
  function say(at, text, { sign, ms = 2900, who, force, cls = '' } = {}) {
    const p = where(typeof at === 'function' ? at() : at)
    if (!p) return false
    const w = Math.min(230, 40 + text.length * 7.4),
      [W, H] = where.size()
    if (!force) {
      if (p[0] < w / 2 + 8 || p[0] > W - w / 2 - 8 || p[1] < 78 || p[1] > H - 40) return false
      if (where.busy?.(p[0], p[1] - 30, w)) return false
      for (const b of bubbles) if (!b.over && Math.abs(b.x - p[0]) < (b.w + w) / 2 + 8 && Math.abs(b.y - p[1]) < 64) return false
      // Names and questions stay readable, too.
      for (const l of labels.values()) if (l.x != null && Math.abs(l.x - p[0]) < l.half + w / 2 && p[1] > l.y - 52 && p[1] < l.y + 58) return false
    }
    const el = make('say ' + cls, sign, text),
      words = el.querySelector('span')
    if (who) {
      const b = document.createElement('b')
      b.textContent = who
      words.prepend(b)
    }
    const real = words.offsetWidth
    el.style.setProperty('--half', real / 2 + 'px')
    const b = { el, at, stays: force, end: performance.now() + ms, x: p[0], y: p[1], w: real, h: words.offsetHeight + 13, up: 0, side: 0 }
    bubbles.push(b)
    put(b)
    return true
  }
  const put = (b) => (b.el.style.transform = `translate(${b.x.toFixed(1)}px, ${(b.y - b.up).toFixed(1)}px)`)
  /** When the camera moves, bubbles come closer to each other: the ones further back make room upwards. */
  function space() {
    const [W] = where.size(),
      there = []
    // Nobody covers a question, not even somebody who runs past it.
    for (const l of labels.values()) if (l.first && l.x != null) there.push({ x: l.x, w: l.half * 2 - 14, h: 50, foot: l.y - 2 })
    for (const b of [...bubbles].sort((p, q) => q.y - p.y)) {
      // Words stay inside the picture, and the tail stays with the one who speaks.
      const most = Math.max(0, b.w / 2 - 20),
        side = Math.max(-most, Math.min(most, Math.min(Math.max(b.x, b.w / 2 + 8), W - b.w / 2 - 8) - b.x)),
        x = b.x + side
      let foot = b.y
      for (const o of there.sort((p, q) => q.foot - p.foot))
        if (Math.abs(o.x - x) < (o.w + b.w) / 2 + 6 && foot > o.foot - o.h - 5 && foot - b.h < o.foot + 5) foot = o.foot - o.h - 5
      there.push({ x, w: b.w, h: b.h, foot })
      // A new one starts where there is room, only later it glides.
      const up = b.y - foot
      b.up = b.set ? b.up + (up - b.up) * 0.2 : up
      b.set = true
      if (Math.abs(side - b.side) > 0.5) {
        b.side = side
        b.el.style.setProperty('--side', side.toFixed(1) + 'px')
      }
    }
  }
  /** A `shy` label goes away while it is behind the words of the page. */
  function label(id, at, text, { sign, cls = '', shy } = {}) {
    const old = labels.get(id)
    if (old) {
      old.at = at
      return old
    }
    const l = { el: make('tag ' + cls, sign, text), at, shy, first: cls === 'ask' }
    labels.set(id, l)
    return l
  }
  function drop(id) {
    const l = labels.get(id)
    if (!l) return
    labels.delete(id)
    l.el.classList.add('gone')
    setTimeout(() => l.el.remove(), 260)
  }
  function hush() {
    for (const b of bubbles.splice(0)) b.el.remove()
  }
  function frame() {
    const now = performance.now()
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]
      if (!b.over && now > b.end) {
        b.over = now
        b.el.classList.add('gone')
      }
      if (b.over && now > b.over + 260) {
        b.el.remove()
        bubbles.splice(i, 1)
        continue
      }
      const p = where(typeof b.at === 'function' ? b.at() : b.at)
      if (!p) continue
      b.x = p[0]
      b.y = p[1]
      // Whoever walks behind the words of the page stops talking.
      if (!b.over && !b.stays && where.busy?.(b.x, b.y - 30, b.w * 0.6)) b.end = Math.min(b.end, now)
    }
    space()
    bubbles.forEach(put)
    for (const l of labels.values()) {
      const p = where(typeof l.at === 'function' ? l.at() : l.at)
      l.el.style.visibility = p ? '' : 'hidden'
      l.x = p?.[0]
      l.y = p?.[1]
      if (!p) continue
      l.half ??= l.el.lastChild.offsetWidth / 2 + 10
      if (l.shy) l.el.classList.toggle('gone', !!where.busy?.(p[0], p[1] - 22, l.half * 2))
      const W = where.size()[0]
      l.el.style.transform = `translate(${Math.min(Math.max(p[0], l.half), W - l.half).toFixed(1)}px, ${p[1].toFixed(1)}px)`
    }
  }
  return { say, label, drop, hush, frame, get count() { return bubbles.length } }
}

/** Lines for the building site. Some know the name of the project and the rule of the visitor. */
Fl.lines = {
  work: [
    'Works on my island.',
    'Who named this final_final_v2?',
    'Tests first. Snacks second.',
    'Refactoring the roof.',
    'I brought 14 bricks and a test.',
    'It is not a bug, it is a window.',
    'Rebasing the fence…',
    'Is this load-bearing, or can I delete it?',
    'TODO: add a door.',
    'I read the instructions. Twice.',
    'Hold my context window.',
    'This brick is deprecated.',
    'One small brick for a Bit…',
    'Merge conflict at the staircase!',
    'Do not worry, I have a changelog.',
    'git blame says it was the wind.',
    'Left a comment on that wall.',
    'Same rules, different hat.',
    'It compiles! I mean, it stands.',
    'Lunch is not a race condition.',
    'Who left a console.log in the garden?',
    'I will fix it in the next brick.',
    'Rolling back the stairs.',
    'Ship it! No, literally. The ship is here.',
    'My crate has 12 % battery.',
    'Naming things is hard. This is Brick2.',
    'Review my wall, please.',
    'I asked the other harness. It knew.',
  ],
  start: ['A new project!', 'Coming!', 'Did somebody say bricks?', 'Everybody, crates!', 'I call the roof!', 'Wait for me!'],
  done: ['We did it!', 'Ship it!', 'It stands!', 'No bug! Only a ladybug.', 'And nobody asked twice.', 'Look, it even has a door.', 'Can we do another one?'],
  touch: [
    'Hi! I am {who}.',
    'Psst. I work for you.',
    '{title}. At your service.',
    'Careful, I am holding a crate.',
    'You lead. I carry.',
    'Need a brick?',
    'That tickles.',
    'I was not sleeping. I was compiling.',
    'Point at something. I will fix it.',
  ],
  free: ['I am not even released yet.', 'New here. Where is AGENTS.md?', 'First day. Great rules!', 'I am from next year. It is fine.', 'My harness has no name yet.'],
}
