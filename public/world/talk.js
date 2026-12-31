/** What the Bits say, and the names that hang in the air. Both are normal text on top of the picture. */
Fl.talk = (layer, where) => {
  const { clamp } = Fl.math,
    bubbles = [],
    labels = new Map()
  let last = 0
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
  /** How far words move to one side to stay inside the picture. The tail stays with the one who speaks. */
  function aside(x, w) {
    const most = Math.max(0, w / 2 - 20)
    return clamp(Math.min(Math.max(x, w / 2 + 8), where.size()[0] - w / 2 - 8) - x, -most, most)
  }
  /** Names and questions that can be read right now, with some room around. Nobody covers them, not even somebody who runs past. */
  const names = (room = 0) =>
    [...labels.values()]
      .filter((l) => l.x != null && !l.el.classList.contains('gone'))
      .map((l) => ({ x: l.x, w: l.half * 2 - 14 + room * 2, h: l.high + room * 2, foot: l.y - 2 + room }))
  const meets = (o, x, foot, w, h) => Math.abs(o.x - x) < (o.w + w) / 2 + 6 && foot > o.foot - o.h - 5 && foot - h < o.foot + 5
  /**
   * The ones in front first, and new ones before older ones, like in a chat. The order changes only when it is clear:
   * two at the same height would swap with every hop.
   */
  function line(list) {
    for (let i = 1; i < list.length; i++) for (let k = i; k && list[k].y - list[k - 1].y > 34; k--) [list[k - 1], list[k]] = [list[k], list[k - 1]]
    return list
  }
  /**
   * Where all the words go when something moves and bubbles come closer to each other or to a name: the ones further
   * back in the line make room upwards.
   */
  function pile(list, room) {
    const there = names(room)
    return list.map((b) => {
      const side = aside(b.x, b.w),
        x = b.x + side
      let foot = b.y
      for (const o of there.sort((p, q) => q.foot - p.foot)) if (meets(o, x, foot, b.w, b.h)) foot = o.foot - o.h - 5
      there.push({ x, w: b.w, h: b.h, foot })
      // Up there may be the words of the page. Those come first.
      return { b, side, foot, lost: b.y - foot > 12 && !!where.busy?.(x, foot - 30, b.w) }
    })
  }
  /** `at` is a place, or a function for somebody who moves. Two bubbles never cover each other, but a `close` one may push others up. */
  function say(at, text, { sign, ms = 2900, who, force, close, still, cls = '' } = {}) {
    const p = where(typeof at === 'function' ? at() : at)
    if (!p) return false
    const w = Math.min(230, 40 + text.length * 7.4),
      [W, H] = where.size(),
      x = p[0] + aside(p[0], w)
    if (!force) {
      // In a narrow window the words may hang to one side, or hardly anybody could say something.
      const edge = W < 700 ? 24 : w / 2 + 8
      if (p[0] < edge || p[0] > W - edge || p[1] < 78 || p[1] > H - 40) return false
      // Some room around it, too: whoever speaks may be walking.
      if (where.busy?.(x, p[1] - 44, w + 20) || where.busy?.(x, p[1] - 16, w + 20)) return false
      if (names(14).some((l) => meets(l, x, p[1], w, 50))) return false
      const open = bubbles.filter((b) => !b.over)
      if (close ? pile(line([{ x: p[0], y: p[1], w, h: 50 }, ...open]), 14).some((o) => o.lost) : open.some((b) => Math.abs(b.x + b.side - x) < (b.w + w) / 2 + 8 && Math.abs(b.y - b.up - p[1]) < 64)) return false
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
    const b = { el, at, still, stays: force, end: performance.now() + ms, x: p[0], y: p[1], w: real, h: words.offsetHeight + 13, up: 0, gap: 0, side: 0 }
    bubbles.unshift(b)
    put(b)
    return true
  }
  const put = (b) => (b.el.style.transform = `translate(${b.x.toFixed(1)}px, ${(b.y - b.up).toFixed(1)}px)`)
  function space(now) {
    // Without movement there is only one picture now and then. In that one everybody is already in their place.
    const gone = now - last,
      soft = gone > 120 ? 1 : 1 - Math.exp(-0.02 * gone)
    last = now
    // Whoever goes away needs no room any more.
    for (const { b, side, foot, lost } of pile(line(bubbles).filter((b) => !b.over))) {
      // It stays right above what moves below it. Only when it has to jump over something it glides there.
      const up = b.y - foot
      if (Math.abs(up - (b.need ?? up)) > 12) b.gap += b.need - up
      b.gap *= 1 - soft
      b.need = up
      b.up = up + b.gap
      if (lost && !b.stays) b.end = Math.min(b.end, now)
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
    const l = { el: make('tag ' + cls, sign, text), at, shy }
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
      // Some words are over as soon as they are not true any more.
      if (!b.over && (now > b.end || b.still?.() === false)) {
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
      // Whoever walks behind the words of the page or out of the picture stops talking.
      if (!b.over && !b.stays && (b.x < 22 || b.x > where.size()[0] - 22 || where.busy?.(b.x, b.y - 30, b.w * 0.94))) b.end = Math.min(b.end, now)
    }
    for (const l of labels.values()) {
      const p = where(typeof l.at === 'function' ? l.at() : l.at)
      l.el.style.visibility = p ? '' : 'hidden'
      l.x = null
      if (!p) continue
      l.half ??= l.el.lastChild.offsetWidth / 2 + 10
      l.high ??= l.el.lastChild.offsetHeight + 8
      if (l.shy) l.el.classList.toggle('gone', !!where.busy?.(p[0], p[1] - 22, l.half * 2))
      l.x = Math.min(Math.max(p[0], l.half), where.size()[0] - l.half)
      l.y = p[1]
      l.el.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px)`
    }
    space(now)
    bubbles.forEach(put)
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
