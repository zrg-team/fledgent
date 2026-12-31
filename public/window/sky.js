/** The canvas behind the setup: pixels that rise, wires to the clients, and everything that flies. As in the app. */
Fl.sky = (root) => {
  const { calm, beat, h } = Fl.ui
  const el = h('canvas.obSky', { 'aria-hidden': 'true' }),
    g = el.getContext('2d')
  const color = { good: '#79e2c1', ask: '#f0c490', off: '#515b5c' }
  let links = {},
    dots = [],
    going = [],
    frame = 0,
    last = 0
  const rising = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    size: 2 + Math.floor(Math.random() * 3) * 1.5,
    speed: 0.008 + Math.random() * 0.02,
    light: 0.08 + Math.random() * 0.22,
  }))
  const node = (id) => root.querySelector(`[data-node='${id}']`)
  const middle = (e) => {
    const r = e.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  const way = (a, b) => (p) => {
    const q = 1 - p,
      c = (b.y - a.y) * 0.62
    return {
      x: q ** 3 * a.x + 3 * q * q * p * a.x + 3 * q * p * p * b.x + p ** 3 * b.x,
      y: q ** 3 * a.y + 3 * q * q * p * (a.y + c) + 3 * q * p * p * (b.y - c) + p ** 3 * b.y,
    }
  }
  function picture(at) {
    const step = Math.min(0.05, (at - last) / 1000)
    last = at
    const box = el.getBoundingClientRect(),
      ratio = Math.min(2, devicePixelRatio),
      w = Math.round(box.width * ratio),
      t = Math.round(box.height * ratio)
    if (el.width !== w || el.height !== t) {
      el.width = w
      el.height = t
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.clearRect(0, 0, box.width, box.height)
    // While the window grows into the page it is a little smaller than its layout.
    const here = (p) => ({ x: p.x - box.left, y: p.y - box.top })
    const square = (x, y, size) => g.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size)
    g.fillStyle = color.good
    for (const p of rising) {
      if (!calm()) p.y -= p.speed * step
      if (p.y < -0.02) p.y = 1.02
      g.globalAlpha = p.light * Math.min(1, Math.max(0, p.y * 3))
      square(p.x * box.width, p.y * box.height, p.size)
    }
    const core = node('core')?.getBoundingClientRect()
    if (core?.width)
      for (const [id, link] of Object.entries(links)) {
        const foot = node(id + '-foot')?.getBoundingClientRect()
        if (!foot?.width) continue
        const a = here({ x: foot.left + foot.width / 2, y: foot.bottom + 6 }),
          end = here({ x: core.left + core.width / 2, y: core.top + 4 })
        if (end.y - a.y < 12) continue
        const c = (end.y - a.y) * 0.62
        g.beginPath()
        g.moveTo(a.x, a.y)
        g.bezierCurveTo(a.x, a.y + c, end.x, end.y - c, end.x, end.y)
        g.strokeStyle = color[link]
        g.lineWidth = link === 'good' ? 2.5 : 2
        g.globalAlpha = link === 'good' ? 0.5 : link === 'ask' ? 0.75 : 0.6
        g.setLineDash(link === 'good' ? [] : link === 'ask' ? [7, 7] : [2, 8])
        g.lineDashOffset = link === 'ask' && !calm() ? -at / 55 : 0
        g.stroke()
        g.setLineDash([])
        if (link === 'good' && !calm()) {
          const along = way(a, end)
          g.fillStyle = color.good
          for (let i = 0; i < 3; i++) {
            const p = (at / 3400 + i / 3) % 1,
              s = along(p)
            g.globalAlpha = Math.sin(p * Math.PI)
            square(s.x, s.y, 5)
          }
        }
      }
    going = going.filter((x) => at - x.began < 900 && x.from.isConnected && x.to.isConnected)
    for (const x of going) {
      const along = way(here(middle(x.from)), here(middle(x.to)))
      g.fillStyle = color[x.tone]
      for (let i = 0; i < x.count; i++) {
        const p = (at - x.began - i * 38) / 560
        if (p < 0 || p > 1) continue
        const s = along(p * p * (3 - 2 * p))
        g.globalAlpha = 1 - i / x.count / 1.4
        square(s.x, s.y, 8 - i * 0.6)
      }
    }
    dots = dots.filter((d) => (d.age += step) < d.life)
    for (const d of dots) {
      d.vy += 340 * step
      d.x += d.vx * step
      d.y += d.vy * step
      g.globalAlpha = 1 - d.age / d.life
      g.fillStyle = color[d.tone]
      square(d.x, d.y, d.size)
    }
    g.globalAlpha = 1
    frame = requestAnimationFrame(picture)
  }
  return {
    el,
    node,
    middle,
    set links(v) {
      links = v
    },
    start() {
      cancelAnimationFrame(frame)
      last = performance.now()
      frame = requestAnimationFrame(picture)
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = 0
    },
    burst(at, tone = 'good', count = 18) {
      if (!at || calm()) return
      const box = el.getBoundingClientRect(),
        m = middle(at)
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2,
          v = 60 + Math.random() * 190
        dots.push({ x: m.x - box.left, y: m.y - box.top, tone, age: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, size: 3 + Math.floor(Math.random() * 3) * 1.5, life: 0.5 + Math.random() * 0.6 })
      }
    },
    /** Light runs from one place to another. */
    async run(from, to, tone = 'good', count = 7) {
      if (!from || !to || calm()) return
      going.push({ from, to, tone, count, began: performance.now() })
      await beat(620)
    },
    /** A piece of knowledge with its words on it, on its way to somebody. */
    async fly(from, to, text, { tone = 'good', delay = 0, takes = 760 } = {}) {
      if (!from || !to || calm()) return
      // The window is moved and scaled while it opens, and everything in it is placed from its own corner.
      const zero = root.getBoundingClientRect(),
        a = middle(from),
        b = middle(to),
        piece = h('div.obPiece', { 'aria-hidden': 'true', 'data-tone': tone }, text)
      piece.style.position = 'absolute'
      root.append(piece)
      a.x -= zero.left
      a.y -= zero.top
      b.x -= zero.left
      b.y -= zero.top
      const bend = (b.x >= a.x ? 1 : -1) * Math.min(90, Math.abs(b.x - a.x) * 0.25 + 20)
      const at = (p, scale, opacity) => ({
        transform: `translate(${a.x + (b.x - a.x) * p + Math.sin(p * Math.PI) * bend}px, ${a.y + (b.y - a.y) * p - Math.sin(p * Math.PI) * 46}px) translate(-50%, -50%) scale(${scale})`,
        opacity,
      })
      await piece
        .animate([at(0, 0.5, 0), at(0.12, 1.06, 1), at(0.3, 1, 1), at(0.6, 1, 1), at(0.85, 0.8, 1), at(1, 0.2, 0)], { duration: takes, delay, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' })
        .finished.catch(() => {})
      piece.remove()
      if (to.isConnected) this.burst(to, tone, 9)
    },
  }
}
