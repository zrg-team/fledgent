/** What the Bits say. It is normal text on top of the picture. */
Fl.talk = (layer, where) => {
  const { clamp } = Fl.math,
    bubbles = []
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
   * Where all the words go when something moves and bubbles come closer to each other: the ones further back in the line
   * make room upwards.
   */
  function pile(list) {
    const there = []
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
      const open = bubbles.filter((b) => !b.over)
      if (close ? pile(line([{ x: p[0], y: p[1], w, h: 50 }, ...open])).some((o) => o.lost) : open.some((b) => Math.abs(b.x + b.side - x) < (b.w + w) / 2 + 8 && Math.abs(b.y - b.up - p[1]) < 64)) return false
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
    space(now)
    bubbles.forEach(put)
  }
  return { say, hush, frame, get count() { return bubbles.length } }
}
