/*
 * The tools of living-art (MIT): seeded chance, noise, colour, shapes, three ways to draw
 * (canvas, shader, lines), the wall around the piece, and the files. art.mjs writes this block
 * into every piece again, so change nothing here.
 */
;(() => {
  'use strict'
  const piece = window.piece
  if (!piece) return
  const [width, height] = piece.size,
    kind = piece.kind,
    pens = piece.pens ?? [{ name: 'black', colour: '#1a1a1a', width: 0.3 }]
  const TAU = Math.PI * 2,
    clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
    lerp = (a, b, t) => a + (b - a) * t,
    smoothstep = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x))

  // ---------------------------------------------------------------- chance and noise

  const hash = (text) => {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    return (h ^ (h >>> 13)) >>> 0
  }

  /** A row of random numbers that is always the same for the same name (sfc32). */
  function chance(name) {
    let a = hash(name),
      b = hash(name + 'b'),
      c = hash(name + 'c'),
      d = 1
    const random = () => {
      const t = (((a + b) | 0) + d) | 0
      d = (d + 1) | 0
      a = b ^ (b >>> 9)
      b = (c + (c << 3)) | 0
      c = (c << 21) | (c >>> 11)
      c = (c + t) | 0
      return (t >>> 0) / 4294967296
    }
    for (let i = 0; i < 15; i++) random()
    return Object.assign(random, {
      range: (from, to) => from + random() * (to - from),
      /** A whole number from `from` to `to`, both included. */
      int: (from, to) => from + Math.floor(random() * (to - from + 1)),
      pick: (list) => list[Math.floor(random() * list.length)],
      chance: (part) => random() < part,
      gauss: (middle = 0, spread = 1) =>
        middle + spread * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random()),
      /** weighted([['red', 1], ['blue', 5]]) */
      weighted: (list) => {
        let x = random() * list.reduce((n, [, w]) => n + w, 0)
        return (list.find(([, w]) => (x -= w) < 0) ?? list.at(-1))[0]
      },
      shuffle: (list) => {
        const out = [...list]
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1))
          ;[out[i], out[j]] = [out[j], out[i]]
        }
        return out
      },
      /** A second row that does not change when the first one is used more or less often. */
      fork: (more) => chance(name + '/' + more),
    })
  }

  /** Gradient noise from about -1 to 1, in 2, 3 or 4 directions. */
  function makeNoise(random) {
    const p = new Uint8Array(512),
      flat = new Float32Array(512),
      deep = new Float32Array(1024)
    const order = random.shuffle(Array.from({ length: 256 }, (_, i) => i))
    for (let i = 0; i < 512; i++) p[i] = order[i & 255]
    for (let i = 0; i < 256; i++) {
      const a = random() * TAU
      flat[i * 2] = Math.cos(a)
      flat[i * 2 + 1] = Math.sin(a)
      const v = [0, 0, 0, 0].map(() => random.gauss()),
        n = Math.hypot(...v)
      for (let k = 0; k < 4; k++) deep[i * 4 + k] = v[k] / n
    }
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
    function two(x, y) {
      const i = Math.floor(x),
        j = Math.floor(y),
        a = x - i,
        b = y - j,
        u = fade(a),
        v = fade(b)
      const at = (di, dj) => {
        const g = p[p[(i + di) & 255] + ((j + dj) & 255)] * 2
        return flat[g] * (a - di) + flat[g + 1] * (b - dj)
      }
      return lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), v) * 1.5
    }
    function four(x, y, z, w) {
      const at = [x, y, z, w].map(Math.floor),
        [a, b, c, d] = [x - at[0], y - at[1], z - at[2], w - at[3]],
        [fa, fb, fc, fd] = [fade(a), fade(b), fade(c), fade(d)]
      let sum = 0
      for (let k = 0; k < 16; k++) {
        const i = k & 1,
          j = (k >> 1) & 1,
          l = (k >> 2) & 1,
          m = k >> 3
        const part = (i ? fa : 1 - fa) * (j ? fb : 1 - fb) * (l ? fc : 1 - fc) * (m ? fd : 1 - fd)
        if (!part) continue
        const g =
          p[
            p[p[p[(at[0] + i) & 255] + ((at[1] + j) & 255)] + ((at[2] + l) & 255)] + ((at[3] + m) & 255)
          ] * 4
        sum +=
          part *
          (deep[g] * (a - i) + deep[g + 1] * (b - j) + deep[g + 2] * (c - l) + deep[g + 3] * (d - m))
      }
      return sum * 1.7
    }
    const noise = (x, y, z, w = 0) => (z === undefined ? two(x, y) : four(x, y, z, w))
    /** Several layers, each one finer and weaker. */
    noise.fbm = (x, y, { octaves = 5, gain = 0.5, z, w } = {}) => {
      let sum = 0,
        power = 1,
        all = 0
      for (let i = 0; i < octaves; i++) {
        sum += power * noise(x, y, z, w)
        all += power
        power *= gain
        // Turned a little for each layer, so that no grid shows.
        ;[x, y] = [1.6 * x + 1.2 * y + 17.3, -1.2 * x + 1.6 * y + 9.1]
        if (z !== undefined) z *= 2
      }
      return sum / all
    }
    /** Changes with t from 0 to 1 and is the same again at 1. A large `way` moves more. */
    noise.loop = (x, y, t, way = 0.4) => four(x, y, way * Math.cos(TAU * t), way * Math.sin(TAU * t))
    /** The flow around the hills of the noise: it never ends in a point. */
    noise.curl = (x, y, z, w) => {
      const e = 0.01
      return [
        (noise(x, y + e, z, w) - noise(x, y - e, z, w)) / (2 * e),
        (noise(x - e, y, z, w) - noise(x + e, y, z, w)) / (2 * e),
      ]
    }
    return noise
  }

  // ---------------------------------------------------------------- colour in OKLab

  const encode = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055),
    decode = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
  function toLinear([l, a, b]) {
    const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
      4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
      -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
    ]
  }
  function toLab(rgb) {
    const [r, g, b] = rgb.map(decode)
    const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
      1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z,
      0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z,
    ]
  }
  /** Colours that a screen can not show lose strength, but keep their lightness and their hue. */
  function fromLab([l, a, b], alpha = 1) {
    const fits = (k) => toLinear([l, a * k, b * k]).every((x) => x > -0.0005 && x < 1.0005)
    let k = 1
    if (!fits(1)) {
      let low = 0
      for (let i = 0; i < 12; i++) fits((low + k) / 2) ? (low = (low + k) / 2) : (k = (low + k) / 2)
      k = low
    }
    const c = toLinear([l, a * k, b * k]).map((x) => Math.round(encode(clamp(x)) * 2550) / 10)
    return `rgb(${c.join(' ')}${alpha < 1 ? ' / ' + Math.round(alpha * 1000) / 1000 : ''})`
  }
  const known = new Map(),
    asker = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  /** Any CSS colour as [L, a, b, alpha]. */
  function lab(colour) {
    let found = known.get(colour)
    if (!found) {
      const own = /^rgb\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(colour)
      let c = own?.slice(1).map((x, i) => (i < 3 ? x / 255 : Number(x ?? 1)))
      if (!c) {
        asker.fillStyle = '#ff00fe'
        asker.fillStyle = colour
        if (asker.fillStyle === '#ff00fe') throw Error(`"${colour}" is not a colour.`)
        asker.clearRect(0, 0, 1, 1)
        asker.fillRect(0, 0, 1, 1)
        c = [...asker.getImageData(0, 0, 1, 1).data].map((x) => x / 255)
      }
      found = [...toLab(c.slice(0, 3)), c[3]]
      if (known.size > 5000) known.clear()
      known.set(colour, found)
    }
    return found
  }
  /** Lightness 0 to 1, strength 0 to about 0.3, hue in degrees. */
  const oklch = (l, c, h, alpha) =>
    fromLab([l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)], alpha)
  const mix = (one, two, t) => {
    const a = lab(one),
      b = lab(two)
    return fromLab(
      [0, 1, 2].map((i) => lerp(a[i], b[i], t)),
      lerp(a[3], b[3], t),
    )
  }
  const fade = (colour, alpha) => fromLab(lab(colour), alpha)
  /** ramp(['#123', '#f80', '#fff']) gives a function from 0..1 to a colour. */
  const ramp = (list) => {
    const made = []
    return (t) => {
      const i = Math.round(clamp(t) * 255)
      if (made[i]) return made[i]
      const x = (i / 255) * (list.length - 1),
        k = Math.min(Math.floor(x), list.length - 2)
      return (made[i] = list.length < 2 ? list[0] : mix(list[k], list[k + 1], x - k))
    }
  }

  // ---------------------------------------------------------------- shapes, as lists of [x, y]

  const whole = [0, 0, width, height]
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const long = (points) => points.reduce((n, p, i) => (i ? n + far(p, points[i - 1]) : 0), 0)
  const around = (x, y, r, n = Math.max(24, Math.round(r * 4))) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = ((i % n) / n) * TAU
      return [x + Math.cos(a) * r, y + Math.sin(a) * r]
    })
  /** Is a point in this outline? The edges are kept in 64 floors, so that long outlines stay quick. */
  function within(outline) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of outline) {
      if (x < x0) x0 = x
      if (y < y0) y0 = y
      if (x > x1) x1 = x
      if (y > y1) y1 = y
    }
    const floors = Array.from({ length: 64 }, () => []),
      floor = (y) => Math.min(63, Math.floor(((y - y0) / (y1 - y0 || 1)) * 64))
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length]
      if (ay === by) return
      for (let k = floor(Math.min(ay, by)); k <= floor(Math.max(ay, by)); k++)
        floors[k].push([ax, ay, bx, by])
    })
    return (x, y) => {
      if (!(x >= x0 && y >= y0 && x <= x1 && y <= y1)) return false
      let is = false
      for (const [ax, ay, bx, by] of floors[floor(y)])
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is
      return is
    }
  }
  /** The parts of a line where `keep(x, y)` is true. */
  function cut(points, keep, step = Math.min(width, height) / 400) {
    const out = []
    let part = null,
      was = false
    points.forEach((p, i) => {
      if (!i) {
        was = keep(...p)
        if (was) out.push((part = [p]))
        return
      }
      const q = points[i - 1],
        n = Math.max(1, Math.ceil(far(p, q) / step)),
        at = (t) => [lerp(q[0], p[0], t), lerp(q[1], p[1], t)]
      for (let k = 1; k <= n; k++) {
        const is = keep(...at(k / n))
        if (is !== was) {
          let a = (k - 1) / n,
            b = k / n
          for (let s = 0; s < 10; s++)
            keep(...at((a + b) / 2)) === was ? (a = (a + b) / 2) : (b = (a + b) / 2)
          if (is) out.push((part = [at(b)]))
          else part.push(at(a))
          was = is
        }
      }
      if (was) part.push(p)
    })
    return out.filter((line) => long(line) > step / 4)
  }
  /** A soft line through all points. */
  function curve(points, { closed = false, step = Math.min(width, height) / 250 } = {}) {
    if (points.length < 3) return points
    const n = points.length,
      get = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]),
      out = []
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)],
        parts = Math.max(1, Math.ceil(far(b, c) / step))
      for (let k = 0; k < parts; k++) {
        const t = k / parts
        out.push(
          [0, 1].map(
            (j) =>
              0.5 *
              (2 * b[j] +
                (c[j] - a[j]) * t +
                (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
                (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3),
          ),
        )
      }
    }
    out.push(closed ? out[0] : points[n - 1])
    return out
  }
  /** The same line without the points that nobody would miss. */
  function simple(points, off = Math.min(width, height) / 20000) {
    if (points.length < 3) return points
    const keep = new Uint8Array(points.length),
      jobs = [[0, points.length - 1]]
    keep[0] = keep[points.length - 1] = 1
    while (jobs.length) {
      const [a, b] = jobs.pop(),
        [ax, ay] = points[a],
        dx = points[b][0] - ax,
        dy = points[b][1] - ay,
        n = Math.hypot(dx, dy)
      let most = off,
        at = 0
      for (let i = a + 1; i < b; i++) {
        const x = points[i][0] - ax,
          y = points[i][1] - ay,
          d = n < 1e-9 ? Math.hypot(x, y) : Math.abs(x * dy - y * dx) / n
        if (d > most) [most, at] = [d, i]
      }
      if (at) {
        keep[at] = 1
        jobs.push([a, at], [at, b])
      }
    }
    return points.filter((_, i) => keep[i])
  }
  /** The direction to the left of a line at each of its points. */
  const sides = (points) =>
    points.map((_, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)],
        n = far(a, b) || 1
      return [(a[1] - b[1]) / n, (b[0] - a[0]) / n]
    })
  /** The outline of a stroke. `wide` is a number or a function of the way along it, 0 to 1. */
  function ribbon(points, wide) {
    const left = [],
      right = [],
      n = sides(points)
    points.forEach(([x, y], i) => {
      const w = (typeof wide === 'function' ? wide(i / (points.length - 1 || 1)) : wide) / 2
      left.push([x + n[i][0] * w, y + n[i][1] * w])
      right.unshift([x - n[i][0] * w, y - n[i][1] * w])
    })
    return [...left, ...right]
  }
  /** Parallel lines in an outline. */
  function hatch(outline, { angle = 45, gap = 1, shift = 0 } = {}) {
    const a = (angle * Math.PI) / 180,
      [c, s] = [Math.cos(a), Math.sin(a)],
      turned = outline.map(([x, y]) => [x * c + y * s, -x * s + y * c]),
      high = turned.map((p) => p[1]),
      out = []
    for (
      let y = Math.ceil(Math.min(...high) / gap) * gap + shift * gap, k = 0;
      y < Math.max(...high);
      y += gap, k++
    ) {
      const hits = []
      turned.forEach(([ax, ay], i) => {
        const [bx, by] = turned[(i + 1) % turned.length]
        if (ay > y !== by > y) hits.push(ax + ((y - ay) / (by - ay)) * (bx - ax))
      })
      hits.sort((p, q) => p - q)
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const line = [
          [hits[i] * c - y * s, hits[i] * s + y * c],
          [hits[i + 1] * c - y * s, hits[i + 1] * s + y * c],
        ]
        out.push(k % 2 ? line.reverse() : line)
      }
    }
    return out
  }
  /**
   * A quick copy of a slow function of the place: it is asked once for each knot of a grid. Instead
   * of a function it also takes a list of numbers with its number of columns, row by row.
   */
  function field(value, step = Math.min(width, height) / 300, columns) {
    const list = typeof value !== 'function',
      cols = list ? columns : Math.ceil(width / step) + 1,
      rows = list ? value.length / columns : Math.ceil(height / step) + 1,
      dx = width / (cols - 1),
      dy = height / (rows - 1),
      v = list ? value : new Float32Array(cols * rows)
    if (!list)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) v[j * cols + i] = value(i * dx, j * dy)
    return (x, y) => {
      const a = clamp(x / dx, 0, cols - 1.001),
        b = clamp(y / dy, 0, rows - 1.001),
        i = Math.floor(a),
        j = Math.floor(b),
        k = j * cols + i
      return lerp(lerp(v[k], v[k + 1], a - i), lerp(v[k + cols], v[k + cols + 1], a - i), b - j)
    }
  }
  /** Lines of equal height in `value(x, y)`, joined to long lines. Closed ones end where they start. */
  function contours(value, levels, { step = Math.min(width, height) / 160, box = whole } = {}) {
    const [x0, y0, x1, y1] = box,
      cols = Math.ceil((x1 - x0) / step) + 1,
      rows = Math.ceil((y1 - y0) / step) + 1,
      dx = (x1 - x0) / (cols - 1),
      dy = (y1 - y0) / (rows - 1),
      v = new Float32Array(cols * rows),
      out = []
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) v[j * cols + i] = value(x0 + i * dx, y0 + j * dy)
    for (const level of [levels].flat()) {
      const links = new Map(),
        link = (a, b) => {
          links.has(a) ? links.get(a).push(b) : links.set(a, [b])
          links.has(b) ? links.get(b).push(a) : links.set(b, [a])
        }
      for (let j = 0; j < rows - 1; j++)
        for (let i = 0; i < cols - 1; i++) {
          const k = j * cols + i,
            [a, b, c, d] = [v[k], v[k + 1], v[k + cols + 1], v[k + cols]].map((x) => x > level),
            kindOf = a * 8 + b * 4 + c * 2 + d * 1
          if (!kindOf || kindOf === 15) continue
          // Even numbers are edges to the right, odd ones edges down.
          const top = k * 2,
            left = k * 2 + 1,
            bottom = (k + cols) * 2,
            right = (k + 1) * 2 + 1
          if (kindOf === 5 || kindOf === 10) {
            const middle = (v[k] + v[k + 1] + v[k + cols + 1] + v[k + cols]) / 4 > level
            if (middle === (kindOf === 10)) (link(top, right), link(left, bottom))
            else (link(top, left), link(right, bottom))
          } else {
            const hit = [a !== b && top, b !== c && right, c !== d && bottom, d !== a && left]
            link(...hit.filter((x) => x !== false))
          }
        }
      const place = (edge) => {
        const k = edge >> 1,
          i = k % cols,
          j = Math.floor(k / cols),
          a = v[k],
          b = v[edge & 1 ? k + cols : k + 1],
          t = (level - a) / (b - a)
        return edge & 1 ? [x0 + i * dx, y0 + (j + t) * dy] : [x0 + (i + t) * dx, y0 + j * dy]
      }
      const walk = (start) => {
        const line = [start]
        let now = start
        for (;;) {
          const next = links.get(now)?.pop()
          if (next === undefined) break
          const back = links.get(next)
          back.splice(back.indexOf(now), 1)
          line.push((now = next))
          if (now === start) break
        }
        if (line.length > 2) out.push(Object.assign(line.map(place), { level, closed: now === start }))
      }
      for (const [edge, to] of links) if (to.length === 1) walk(edge)
      for (const [edge, to] of links) if (to.length) walk(edge)
    }
    return out
  }

  /** Tools that need chance or the size of the piece. */
  const makers = (random) => ({
    /** Points that keep a distance from each other, but follow no grid. */
    scatter(gap, { box = whole, inside = () => true } = {}) {
      const [x0, y0, x1, y1] = box,
        cell = gap / Math.SQRT2,
        cols = Math.ceil((x1 - x0) / cell),
        rows = Math.ceil((y1 - y0) / cell),
        grid = new Int32Array(cols * rows).fill(-1),
        out = [],
        open = []
      const add = (p) => {
        grid[Math.floor((p[1] - y0) / cell) * cols + Math.floor((p[0] - x0) / cell)] = out.length
        open.push(p)
        out.push(p)
      }
      const free = ([x, y]) => {
        if (x < x0 || y < y0 || x >= x1 || y >= y1) return false
        const i = Math.floor((x - x0) / cell),
          j = Math.floor((y - y0) / cell)
        for (let b = Math.max(0, j - 2); b <= Math.min(rows - 1, j + 2); b++)
          for (let a = Math.max(0, i - 2); a <= Math.min(cols - 1, i + 2); a++) {
            const k = grid[b * cols + a]
            if (k >= 0 && far(out[k], [x, y]) < gap) return false
          }
        return true
      }
      add([random.range(x0, x1), random.range(y0, y1)])
      while (open.length) {
        const i = Math.floor(random() * open.length),
          [x, y] = open[i]
        let found = false
        for (let k = 0; k < 24 && !found; k++) {
          const a = random() * TAU,
            r = gap * (1 + random()),
            p = [x + Math.cos(a) * r, y + Math.sin(a) * r]
          if (free(p)) found = !add(p)
        }
        if (!found) open.splice(i, 1)
      }
      return out.filter(([x, y]) => inside(x, y))
    },
    /**
     * Circles that do not touch, large ones first. `inside(x, y)` says yes or no, or gives the
     * distance to the edge of the area, so that whole circles stay inside.
     */
    pack({
      count = 400,
      min = 4,
      max = 60,
      gap = 1,
      tries = count * 30,
      fall = 2,
      box = whole,
      inside,
    } = {}) {
      const out = []
      for (let k = 0; k < tries && out.length < count; k++) {
        const x = random.range(box[0], box[2]),
          y = random.range(box[1], box[3]),
          is = inside?.(x, y) ?? true
        if (is === false) continue
        let r = min + (max - min) * (1 - k / tries) ** fall
        if (typeof is === 'number') r = Math.min(r, is)
        for (let i = 0; i < out.length && r >= min; i++)
          r = Math.min(r, Math.hypot(out[i].x - x, out[i].y - y) - out[i].r - gap)
        if (r >= min) out.push({ x, y, r })
      }
      return out
    },
    /**
     * Lines that follow `angle(x, y)` (radians) and keep a distance, after Jobard and Lefer.
     * `gap` is a number or a function of the place. `tight` says how near a line may come before it ends.
     */
    streamlines({
      angle,
      gap,
      min,
      max = Infinity,
      tight = 0.65,
      box = whole,
      inside = () => true,
      from = [],
    }) {
      const near = typeof gap === 'function' ? gap : () => gap,
        [x0, y0, x1, y1] = box
      let cell = 0
      for (let i = 0; i <= 24; i++)
        for (let j = 0; j <= 24; j++)
          cell = Math.max(cell, near(lerp(x0, x1, i / 24), lerp(y0, y1, j / 24)))
      const cols = Math.ceil((x1 - x0) / cell) + 1,
        rows = Math.ceil((y1 - y0) / cell) + 1,
        grid = Array.from({ length: cols * rows }, () => []),
        put = (p) => grid[Math.floor((p[1] - y0) / cell) * cols + Math.floor((p[0] - x0) / cell)].push(p)
      const free = (x, y, d, own) => {
        const i = Math.floor((x - x0) / cell),
          j = Math.floor((y - y0) / cell)
        for (let b = Math.max(0, j - 1); b <= Math.min(rows - 1, j + 1); b++)
          for (let a = Math.max(0, i - 1); a <= Math.min(cols - 1, i + 1); a++)
            for (const q of grid[b * cols + a])
              if (q !== own && (q[0] - x) ** 2 + (q[1] - y) ** 2 < d * d) return false
        return true
      }
      const ok = (x, y) => x >= x0 && y >= y0 && x < x1 && y < y1 && inside(x, y)
      function grow(x, y) {
        const halves = [1, -1].map((way) => {
          const line = []
          let [px, py] = [x, y],
            gone = 0
          while (gone < max / 2 && line.length < 6000) {
            const d = near(px, py),
              step = d * 0.3 * way,
              a = angle(px, py),
              m = angle(px + (Math.cos(a) * step) / 2, py + (Math.sin(a) * step) / 2)
            px += Math.cos(m) * step
            py += Math.sin(m) * step
            if (!ok(px, py) || !free(px, py, d * tight)) break
            // Has it come back to itself?
            if (
              line.length > 12 &&
              line.some((q, k) => k < line.length - 8 && far(q, [px, py]) < d * tight)
            )
              break
            line.push([px, py])
            gone += Math.abs(step)
          }
          return line
        })
        return [...halves[1].reverse(), [x, y], ...halves[0]]
      }
      const out = [],
        area = (x1 - x0) * (y1 - y0),
        some = Math.ceil(area / cell ** 2) + 200,
        starts = [...from]
      for (let k = 0; k < some; k++) starts.push([random.range(x0, x1), random.range(y0, y1)])
      for (const start of starts) {
        const queue = [start]
        while (queue.length) {
          const [x, y] = queue.shift()
          if (!ok(x, y) || !free(x, y, near(x, y) * 0.98)) continue
          const line = grow(x, y)
          if (long(line) < (min ?? near(x, y) * 4)) continue
          line.forEach(put)
          out.push(line)
          sides(line).forEach(([nx, ny], i) => {
            if (i % 3) return
            const [px, py] = line[i],
              d = near(px, py)
            queue.push([px + nx * d, py + ny * d], [px - nx * d, py - ny * d])
          })
        }
      }
      return out
    },
  })

  // ---------------------------------------------------------------- one picture

  const all = { TAU, clamp, lerp, smoothstep, oklch, mix, fade, ramp, lab, around, within, cut, curve, simple, sides, ribbon, hatch, field, contours, long } // prettier-ignore
  const usual = Object.fromEntries(Object.entries(piece.sliders ?? {}).map(([k, s]) => [k, s.value]))
  const problems = []

  function tools({ seed, sliders, t = 0 }, more) {
    const random = chance(String(seed))
    return { ...all, random, noise: makeNoise(chance(seed + '/noise')), ...makers(random), seed, t, width, height, sliders: { ...usual, ...sliders }, ...more } // prettier-ignore
  }

  const grains = new Map()
  function grainOf(seed) {
    if (!grains.has(seed)) {
      const tile = new OffscreenCanvas(512, 512),
        ctx = tile.getContext('2d'),
        picture = ctx.createImageData(512, 512),
        random = chance(seed + '/grain')
      for (let i = 0; i < picture.data.length; i += 4) {
        const v = 128 + (random() + random() + random() - 1.5) * 150
        picture.data[i] = picture.data[i + 1] = picture.data[i + 2] = v
        picture.data[i + 3] = 255
      }
      ctx.putImageData(picture, 0, 0)
      if (grains.size > 8) grains.clear()
      grains.set(seed, tile)
    }
    return grains.get(seed)
  }

  /** What only a canvas piece has. All sizes count in the units of the piece. */
  function canvasTools(canvas, ctx, scale, seed, art) {
    const { random } = art
    return {
      ctx,
      scale,
      path(points, closed) {
        const path = new Path2D()
        points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
        if (closed) path.closePath()
        return path
      },
      /** For ctx.filter, which does not know the units of the piece. */
      blur: (units) => `blur(${units * scale}px)`,
      /** Draws on a sheet of its own first. `mask` draws where the sheet stays. */
      layer(draw, { blend = 'source-over', alpha = 1, blur = 0, mask } = {}) {
        const sheet = (draw, on) => {
          const own = new OffscreenCanvas(canvas.width, canvas.height),
            c = own.getContext('2d')
          c.lineCap = c.lineJoin = 'round'
          c.scale(scale, scale)
          draw(c)
          if (on) {
            c.setTransform(1, 0, 0, 1, 0, 0)
            c.globalCompositeOperation = 'destination-in'
            c.globalAlpha = 1
            c.filter = 'none'
            c.drawImage(on, 0, 0)
          }
          return own
        }
        const own = sheet(draw, mask && sheet(mask))
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = blend
        ctx.globalAlpha = alpha
        if (blur) ctx.filter = `blur(${blur * scale}px)`
        ctx.drawImage(own, 0, 0)
        ctx.restore()
      },
      /** A stroke of a brush with single hairs. `dry` is how early and how often the paint ends. */
      brush(
        line,
        {
          wide = 12,
          colour = '#111',
          hairs = Math.max(4, Math.round(wide * 0.9)),
          dry = 0.25,
          spread = 0.04,
          press = (x) => 0.7 + 0.3 * Math.min(1, 6 * x, 4 * (1 - x)),
          on = ctx,
        } = {},
      ) {
        const n = sides(line),
          [l, a, b, alpha] = lab(colour),
          last = line.length - 1
        for (let k = 0; k < hairs; k++) {
          const side = ((k + random()) / hairs) * 2 - 1,
            from = Math.floor(random() ** 3 * dry * last * 0.6),
            to = last - Math.floor(random() ** 2 * dry * last)
          on.strokeStyle = fromLab([l + random.gauss(0, spread), a, b], alpha * random.range(1 - dry, 1))
          on.lineWidth = (wide / hairs) * random.range(0.7, 2.1)
          on.beginPath()
          for (let i = from; i <= to; i++) {
            const w = (side * press(i / last) * wide) / 2
            on.lineTo(line[i][0] + n[i][0] * w, line[i][1] + n[i][1] * w)
          }
          on.stroke()
        }
      },
      /** Fine grain over everything so far, the same at every resolution. */
      grain(strength = 0.25, { size = 1, blend = 'soft-light' } = {}) {
        ctx.save()
        ctx.globalCompositeOperation = blend
        ctx.globalAlpha = strength
        ctx.fillStyle = ctx.createPattern(grainOf(seed), 'repeat')
        ctx.scale(size, size)
        ctx.fillRect(0, 0, width / size, height / size)
        ctx.restore()
      },
    }
  }

  /** All lines of a pen drawing, cut at the masks and at the edge, in the order of the least way. */
  let plan
  function plot(o) {
    const key = JSON.stringify([o.seed, { ...usual, ...o.sliders }, o.t ?? 0])
    if (plan?.key === key) return plan
    const margin = piece.margin ?? 12,
      made = pens.map(() => []),
      masks = [],
      art = tools(o, { margin, pens }),
      frame = (x, y) => x >= margin && y >= margin && x <= width - margin && y <= height - margin
    let drawn = 0,
      outside = 0
    art.line = (points, pen = 0) => {
      if (!made[pen])
        throw Error(`There is no pen ${pen}. The piece has ${pens.length}, counted from 0.`)
      if (points.some((p) => !Number.isFinite(p[0] + p[1])))
        throw Error('A line has a point that is not a number.')
      const inside = cut(points, frame),
        length = long(points)
      drawn += length
      outside += length - inside.reduce((n, line) => n + long(line), 0)
      for (const line of inside)
        made[pen].push(
          ...(masks.length ? cut(line, (x, y) => !masks.some((is) => is(x, y)), 0.4) : [line]),
        )
    }
    art.circle = (x, y, r, pen) => art.line(around(x, y, r), pen)
    /** Later lines stay out of this shape: an outline, or a function that says yes or no. */
    art.mask = (shape) => masks.push(typeof shape === 'function' ? shape : within(shape))
    const steps = piece.draw(art)
    if (steps?.next) for (const _ of steps);
    let way = 0,
      ink = 0,
      tiny = 0,
      lifts = 0
    const wet = new Map()
    const layers = made.map((lines, pen) => {
      const left = lines.map((line) => simple(line, 0.02)).filter((line) => line.length > 1),
        out = []
      tiny += left.filter((line) => long(line) < 0.5).length
      // The next line is the one whose start or end is nearest to the pen.
      const cell = 10,
        grid = new Map(),
        id = ([x, y]) => Math.floor(x / cell) + ',' + Math.floor(y / cell)
      const put = (p, i, end) => (grid.get(id(p)) ?? grid.set(id(p), []).get(id(p))).push([p, i, end])
      left.forEach((line, i) => (put(line[0], i, 0), put(line.at(-1), i, 1)))
      const used = new Uint8Array(left.length)
      let at = [0, 0]
      for (let n = 0; n < left.length; n++) {
        let best,
          least = Infinity
        const [cx, cy] = at.map((x) => Math.floor(x / cell))
        for (let r = 0; r < 200 && (!best || (r - 1) * cell < least); r++)
          for (let a = -r; a <= r; a++)
            for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : 2 * r || 1) {
              const list = grid.get(cx + a + ',' + (cy + b))
              for (let k = (list?.length ?? 0) - 1; k >= 0; k--) {
                if (used[list[k][1]]) list.splice(k, 1)
                else if (far(list[k][0], at) < least) [least, best] = [far(list[k][0], at), list[k]]
              }
            }
        const [, i, end] = best
        used[i] = 1
        const line = end ? [...left[i]].reverse() : left[i]
        way += least
        if (least < 0.06 && out.length) out.at(-1).push(...line.slice(1))
        else {
          out.push([...line])
          lifts++
        }
        at = line.at(-1)
      }
      for (const line of out)
        line.forEach((p, i) => {
          if (!i) return
          const d = far(p, line[i - 1]),
            n = Math.ceil(d / 0.5)
          ink += d
          for (let k = 0; k < n; k++) {
            const spot =
              Math.floor(lerp(line[i - 1][0], p[0], (k + 0.5) / n)) +
              ',' +
              Math.floor(lerp(line[i - 1][1], p[1], (k + 0.5) / n))
            wet.set(spot, (wet.get(spot) ?? 0) + (d / n) * pens[pen].width)
          }
        })
      return out
    })
    const soaked = [...wet.values()].filter((x) => x > 2.2).length
    return (plan = {
      key,
      layers,
      count: layers.reduce((n, l) => n + l.length, 0),
      metres: ink / 1000,
      // An ordinary plotter draws about 4 cm in a second and needs a third of a second for each lift.
      minutes: (ink / 40 + way / 100 + lifts * 0.35) / 60,
      lifts,
      tiny,
      soaked,
      outside: drawn ? outside / drawn : 0,
    })
  }
  const paper = piece.paper ?? '#f6f5f1'
  function drawLines(ctx, plan, from = 0, to = Infinity) {
    const [light] = lab(paper)
    ctx.globalCompositeOperation = light > 0.5 ? 'darken' : 'lighten'
    let at = 0
    plan.layers.forEach((lines, pen) => {
      ctx.strokeStyle = pens[pen].colour
      ctx.lineWidth = pens[pen].width
      ctx.beginPath()
      for (const line of lines)
        for (let i = 1; i < line.length; i++) {
          const d = far(line[i], line[i - 1])
          if (at + d > from && at < to) {
            const [a, b] = [Math.max(0, (from - at) / d), Math.min(1, (to - at) / d)],
              point = (t) => [0, 1].map((j) => lerp(line[i - 1][j], line[i][j], t))
            if (i === 1 || a > 0) ctx.moveTo(...point(a))
            ctx.lineTo(...point(b))
          }
          at += d
        }
      ctx.stroke()
    })
  }

  // ---------------------------------------------------------------- shaders

  const library = `
const float TAU = 6.28318530718;
/* Whole numbers in, chance out: the same on every graphics card. */
uvec3 mixed(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
uvec2 mixed(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  return v ^ (v >> 16u);
}
float hash(vec3 cell) { return float(mixed(uvec3(ivec3(floor(cell)))).x) / 4294967295.0; }
float hash(vec2 cell) { return hash(vec3(cell, 0.0)); }
vec2 hash2(vec2 cell) { return vec2(mixed(uvec2(ivec2(floor(cell))))) / 4294967295.0; }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float dotted(ivec2 i, vec2 f, vec2 o) { return dot(vec2(mixed(uvec2(i + ivec2(o)))) / 2147483648.0 - 1.0, f - o); }
/* Gradient noise, about -1 to 1. */
float noise(vec2 p) {
  vec2 c = floor(p), f = p - c, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 i = ivec2(c);
  return 1.7 * mix(mix(dotted(i, f, vec2(0, 0)), dotted(i, f, vec2(1, 0)), u.x),
                   mix(dotted(i, f, vec2(0, 1)), dotted(i, f, vec2(1, 1)), u.x), u.y);
}
float dotted(ivec3 i, vec3 f, vec3 o) { return dot(vec3(mixed(uvec3(i + ivec3(o)))) / 2147483648.0 - 1.0, f - o); }
float noise(vec3 p) {
  vec3 c = floor(p), f = p - c, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec3 i = ivec3(c);
  return 1.5 * mix(
    mix(mix(dotted(i, f, vec3(0, 0, 0)), dotted(i, f, vec3(1, 0, 0)), u.x),
        mix(dotted(i, f, vec3(0, 1, 0)), dotted(i, f, vec3(1, 1, 0)), u.x), u.y),
    mix(mix(dotted(i, f, vec3(0, 0, 1)), dotted(i, f, vec3(1, 0, 1)), u.x),
        mix(dotted(i, f, vec3(0, 1, 1)), dotted(i, f, vec3(1, 1, 1)), u.x), u.y), u.z);
}
float fbm(vec2 p, int octaves) {
  float sum = 0.0, power = 0.5;
  for (int i = 0; i < octaves; i++) { sum += power * noise(p); power *= 0.5; p = mat2(1.6, -1.2, 1.2, 1.6) * p + 17.3; }
  return sum;
}
float fbm(vec3 p, int octaves) {
  float sum = 0.0, power = 0.5;
  for (int i = 0; i < octaves; i++) { sum += power * noise(p); power *= 0.5; p = vec3(mat2(1.6, -1.2, 1.2, 1.6) * p.xy, p.z * 2.0) + 17.3; }
  return sum;
}
/* A point on a circle, once around in the time of the loop. */
vec2 loop(float r) { return r * vec2(cos(TAU * t), sin(TAU * t)); }
vec3 encode(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 decode(vec3 c) { return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 fromLab(vec3 v) {
  vec3 q = vec3(v.x + 0.3963377774 * v.y + 0.2158037573 * v.z, v.x - 0.1055613458 * v.y - 0.0638541728 * v.z,
                v.x - 0.0894841775 * v.y - 1.291485548 * v.z);
  q *= q * q;
  return encode(clamp(vec3(4.0767416621 * q.x - 3.3077115913 * q.y + 0.2309699292 * q.z,
    -1.2684380046 * q.x + 2.6097574011 * q.y - 0.3413193965 * q.z,
    -0.0041960863 * q.x - 0.7034186147 * q.y + 1.707614701 * q.z), 0.0, 1.0));
}
vec3 toLab(vec3 c) {
  c = decode(c);
  vec3 q = pow(max(vec3(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b,
    0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b,
    0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b), 0.0), vec3(1.0 / 3.0));
  return vec3(0.2104542553 * q.x + 0.793617785 * q.y - 0.0040720468 * q.z,
    1.9779984951 * q.x - 2.428592205 * q.y + 0.4505937099 * q.z,
    0.0259040371 * q.x + 0.7827717662 * q.y - 0.808675766 * q.z);
}
/* Lightness 0 to 1, strength 0 to about 0.3, hue in degrees. */
vec3 oklch(float l, float c, float h) { float a = radians(h); return fromLab(vec3(l, c * cos(a), c * sin(a))); }
/* Mixes two colours the way eyes expect it. */
vec3 blend(vec3 a, vec3 b, float x) { return fromLab(mix(toLab(a), toLab(b), clamp(x, 0.0, 1.0))); }
/* Distances: below 0 inside, above 0 outside. */
float circle(vec2 p, float r) { return length(p) - r; }
float box(vec2 p, vec2 half_) { vec2 d = abs(p) - half_; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float segment(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
/* Joins two shapes with a soft seam of the width k. */
float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
/* 1 inside, 0 outside, one pixel in between. */
float inside(float d) { return smoothstep(0.75 * pixel, -0.75 * pixel, d); }
/* Dots of a print, from 0 (empty) to 1 (full). */
float halftone(vec2 p, float value, float cells, float angle) {
  p = turn(radians(angle)) * p * cells;
  float d = length(fract(p) - 0.5), r = sqrt(clamp(value, 0.0, 1.0)) * 0.72;
  return smoothstep(0.75 * pixel * cells, -0.75 * pixel * cells, d - r);
}
/* x and y: the distance to the nearest and the second nearest point, z: a number for its cell. */
vec3 cells(vec2 p) {
  vec2 i = floor(p); vec3 best = vec3(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y); float d = length(c + 0.15 + 0.7 * hash2(c) - p);
    if (d < best.x) best = vec3(d, best.x, hash(vec3(c, 3.0))); else best.y = min(best.y, d);
  }
  return best;
}
`
  const ending = `
void main() {
  vec3 sum = vec3(0.0);
  float small = min(uSize.x, uSize.y);
  vec2 here = gl_FragCoord.xy - 0.5 + uShift;
  for (int i = 0; i < uFine * uFine; i++) {
    vec2 at = here + (vec2(i % uFine, i / uFine) + 0.5) / float(uFine);
    vec3 c = clamp(paint((at * 2.0 - uSize) / small), 0.0, 1.0);
    sum += c * c;
  }
  vec3 c = sqrt(sum / float(uFine * uFine));
  if (uGrain > 0.0) {
    vec2 g = (here * 2.0 - uSize) / small;
    float n = noise(g * 430.0 + 50.0) + 0.7 * noise(g * 790.0 + 90.0), l = dot(c, vec3(0.3, 0.6, 0.1));
    c += uGrain * n * (0.35 + 2.6 * l * (1.0 - l));
  }
  uOut = vec4(clamp(c + (hash(here) - 0.5) / 255.0, 0.0, 1.0), 1.0);
}`
  const rgb = (colour) => {
    asker.clearRect(0, 0, 1, 1)
    asker.fillStyle = '#000'
    asker.fillStyle = colour
    asker.fillRect(0, 0, 1, 1)
    return [...asker.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x / 255)
  }
  let gpu
  /** The name, type and numbers of a value for the shader. */
  function uniform([name, x]) {
    const colour = (y) => (typeof y === 'string' ? rgb(y) : y)
    let value = colour(x),
      type = 'float',
      many = ''
    if (Array.isArray(value)) {
      value = value.map(colour)
      if (Array.isArray(value[0])) {
        ;[type, many] = ['vec' + value[0].length, `[${value.length}]`]
        value = value.flat()
      } else if (value.length > 4) many = `[${value.length}]`
      else type = 'vec' + value.length
    }
    if ([value].flat().some((y) => !Number.isFinite(y)))
      throw Error(`The value "${name}" is not a number.`)
    return { name, type, many, value: [value].flat(), text: `uniform ${type} ${name}${many};` }
  }
  function shade(canvas, o) {
    const art = tools(o),
      values = Object.entries({ ...art.sliders, ...piece.values?.(art) }).map(uniform)
    if (!gpu) {
      const own = new OffscreenCanvas(16, 16),
        gl = own.getContext('webgl2', {
          antialias: false,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        })
      if (!gl) throw Error('This browser has no WebGL 2.')
      gpu = { own, gl, made: new Map() }
    }
    const { own, gl, made } = gpu,
      head = values.map((v) => v.text).join('\n')
    if (!made.has(head)) {
      const program = gl.createProgram(),
        code = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uSize, uShift; uniform float t, pixel, uGrain; uniform vec4 seed; uniform int uFine; out vec4 uOut;
${head}
${library}
#line 1
${piece.code}
${ending}`
      for (const [type, text] of [
        [gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main() { gl_Position = vec4(a, 0, 1); }'],
        [gl.FRAGMENT_SHADER, code],
      ]) {
        const shader = gl.createShader(type)
        gl.shaderSource(shader, text)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const text = gl.getShaderInfoLog(shader).replace(/\0/g, '').trim()
          problems.push(...text.split('\n'))
          throw Error('The shader has an error. ' + text)
        }
        gl.attachShader(program, shader)
      }
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error('The shader has an error. ' + gl.getProgramInfoLog(program))
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const a = gl.getAttribLocation(program, 'a')
      gl.enableVertexAttribArray(a)
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
      made.set(head, program)
    }
    const program = made.get(head),
      at = (name) => gl.getUniformLocation(program, name)
    gl.useProgram(program)
    const { width: w, height: h } = canvas,
      random = chance(o.seed + '/shader')
    gl.uniform2f(at('uSize'), w, h)
    gl.uniform1f(at('t'), o.t ?? 0)
    gl.uniform1f(at('pixel'), 2 / Math.min(w, h))
    gl.uniform1f(at('uGrain'), piece.grain ?? 0)
    gl.uniform4f(at('seed'), ...[0, 0, 0, 0].map(() => random() * 100))
    gl.uniform1i(at('uFine'), o.fine ?? 2)
    for (const v of values)
      gl[`uniform${v.type === 'float' ? 1 : v.type.at(-1)}fv`](at(v.name), new Float32Array(v.value))
    // Large pictures in parts, so that no graphics card gives up on them.
    const tile = Math.max(w, h) <= 1600 ? 1600 : 1024,
      [tw, th] = [Math.min(w, tile), Math.min(h, tile)]
    if (own.width !== tw || own.height !== th) [own.width, own.height] = [tw, th]
    const ctx = canvas.getContext('2d')
    for (let y = 0; y < h; y += th)
      for (let x = 0; x < w; x += tw) {
        const [pw, ph] = [Math.min(tw, w - x), Math.min(th, h - y)]
        gl.viewport(0, 0, pw, ph)
        gl.uniform2f(at('uShift'), x, y)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ctx.drawImage(own, 0, th - ph, pw, ph, x, h - y - ph, pw, ph)
      }
  }

  // ---------------------------------------------------------------- pictures and files

  const slow = { willReadFrequently: true }
  /** Draws the piece. Gives a row of steps for pieces that grow, so that people can watch. */
  function* work(canvas, o) {
    const ctx = canvas.getContext('2d', o.read ? slow : undefined),
      scale = canvas.width / width
    ctx.reset()
    if (kind === 'shader') return shade(canvas, o)
    ctx.fillStyle = kind === 'lines' ? paper : (piece.paper ?? '#fff')
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(scale, scale)
    ctx.lineCap = ctx.lineJoin = 'round'
    if (kind === 'lines') return drawLines(ctx, plot(o))
    const art = tools(o)
    Object.assign(art, canvasTools(canvas, ctx, scale, o.seed, art))
    const steps = piece.draw(art)
    if (steps?.next) yield* steps
  }
  function paint(o, canvas = new OffscreenCanvas(1, 1)) {
    canvas.width = Math.round(o.width)
    canvas.height = Math.round((o.width * height) / width)
    for (const _ of work(canvas, o));
    return canvas
  }

  const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0))
  const u32 = (...list) =>
    Uint8Array.from(list.flatMap((n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]))
  function join(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const p of parts) {
      out.set(p, at)
      at += p.length
    }
    return out
  }
  /** A PNG that knows its size on paper and how to make it again. */
  async function png(o) {
    const canvas = paint(o),
      bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()),
      dpi = kind === 'lines' ? canvas.width / (width / 25.4) : 300,
      each = Math.round(dpi / 0.0254)
    const chunk = (name, body) => {
      const inner = join(ascii(name), body)
      let c = -1
      for (const x of inner) {
        c ^= x
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
      }
      return join(u32(body.length), inner, u32(~c >>> 0))
    }
    const about = JSON.stringify({ seed: o.seed, ...usual, ...o.sliders })
    return join(
      bytes.subarray(0, 33),
      chunk('pHYs', join(u32(each, each), [1])),
      chunk('tEXt', ascii('Comment\0' + about.replace(/[^\x20-\x7e]/g, '?'))),
      bytes.subarray(33),
    )
  }
  /** The lines for a plotter, in millimetres, one layer for each pen. */
  function svg(o) {
    const safe = (x) => String(x).replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`),
      n = (x) => String(Math.round(x * 100) / 100)
    const layers = plot(o).layers.map((lines, i) => {
      const d = lines.map((line) => 'M' + line.map((p) => p.map(n).join(' ')).join('L'))
      return `<g inkscape:groupmode="layer" inkscape:label="${i + 1} ${safe(pens[i].name ?? pens[i].colour)}" id="pen${i + 1}" fill="none" stroke="${safe(rgbHex(pens[i].colour))}" stroke-width="${pens[i].width}" stroke-linecap="round" stroke-linejoin="round">\n${d.map((x) => `<path d="${x}"/>`).join('\n')}\n</g>`
    })
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">\n<title>${safe(piece.title)}, ${o.seed}</title>\n${layers.join('\n')}\n</svg>\n`
  }
  const rgbHex = (colour) => '#' + rgb(colour).map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('') // prettier-ignore

  /** One round of the loop as MP4, encoded by the browser. BT.709 with the limited range. */
  async function film(o, tell = () => {}) {
    const fps = o.fps ?? 30,
      w = Math.round(o.width / 2) * 2,
      h = Math.round((o.width * height) / width / 2) * 2,
      count = Math.round(piece.loop * fps),
      canvas = new OffscreenCanvas(w, h),
      ctx = canvas.getContext('2d', slow)
    if (!window.VideoEncoder) throw Error('This browser can not write films. Use Chrome or Edge.')
    const base = { width: w, height: h, framerate: fps, bitrate: Math.round(w * h * 9 * (fps / 30)), avc: { format: 'avc' }, latencyMode: 'quality' } // prettier-ignore
    let config
    for (const profile of ['6400', '4d00', '42e0'])
      for (const level of ['28', '32', '33']) {
        const next = { ...base, codec: 'avc1.' + profile + level }
        if (!config && (await VideoEncoder.isConfigSupported(next)).supported) config = next
      }
    if (!config) throw Error('This browser can not write H.264 at this size. Use Chrome or Edge.')
    const samples = []
    let head, wrong
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const bytes = new Uint8Array(chunk.byteLength)
        chunk.copyTo(bytes)
        samples.push({ bytes, key: chunk.type === 'key' })
        if (meta?.decoderConfig) head = new Uint8Array(meta.decoderConfig.description)
      },
      error: (e) => (wrong = e),
    })
    encoder.configure(config)
    const n = w * h,
      yuv = new Uint8Array(n * 1.5),
      still = new OffscreenCanvas(1, 1)
    for (let i = 0; i < count; i++) {
      paint({ ...o, width: w, t: i / count, read: kind !== 'shader', fine: o.fine ?? 1 }, still)
      ctx.drawImage(still, 0, 0, w, h)
      const p = ctx.getImageData(0, 0, w, h).data
      for (let k = 0, a = 0; k < n; k++, a += 4)
        yuv[k] = (1081344 + p[a] * 11966 + p[a + 1] * 40254 + p[a + 2] * 4064) >> 16
      for (let y = 0, u = n, v = n * 1.25; y < h; y += 2)
        for (let x = 0; x < w; x += 2) {
          const a = (y * w + x) * 4,
            b = a + w * 4,
            r = p[a] + p[a + 4] + p[b] + p[b + 4],
            g = p[a + 1] + p[a + 5] + p[b + 1] + p[b + 5],
            l = p[a + 2] + p[a + 6] + p[b + 2] + p[b + 6]
          yuv[u++] = (33685504 - r * 6596 - g * 22189 + l * 28785) >> 18
          yuv[v++] = (33685504 + r * 28785 - g * 26145 - l * 2640) >> 18
        }
      const frame = new VideoFrame(yuv, {
        format: 'I420', codedWidth: w, codedHeight: h, timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps),
        colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      }) // prettier-ignore
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      frame.close()
      tell((i + 1) / count)
      do await new Promise((ok) => setTimeout(ok))
      while (encoder.encodeQueueSize > 4 && !wrong)
      if (wrong) throw wrong
    }
    await encoder.flush()
    return mp4({ samples, head, w, h, fps })
  }
  function mp4({ samples, head, w, h, fps }) {
    const u16 = (...list) => Uint8Array.from(list.flatMap((n) => [(n >> 8) & 255, n & 255])),
      box = (name, ...parts) =>
        join(u32(8 + parts.reduce((n, p) => n + p.length, 0)), ascii(name), ...parts),
      full = (name, flags, ...parts) => box(name, u32(flags), ...parts),
      none = (n) => new Uint8Array(n),
      matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000),
      keys = samples.flatMap((s, i) => (s.key ? [i + 1] : [])),
      each = 512,
      total = samples.length * each,
      ms = Math.round((samples.length / fps) * 1000)
    const entry = box('avc1', none(6), u16(1), none(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), none(32), u16(24, 0xffff), box('avcC', head), box('colr', ascii('nclx'), u16(1, 1, 1), none(1))) // prettier-ignore
    const index = (start) =>
      box('moov',
        full('mvhd', 0, u32(0, 0, 1000, ms, 0x10000), u16(0x100), none(10), matrix, none(24), u32(2)),
        box('trak',
          full('tkhd', 3, u32(0, 0, 1, 0, ms, 0, 0), none(8), matrix, u32(w * 65536, h * 65536)),
          box('mdia',
            full('mdhd', 0, u32(0, 0, fps * each, total), u16(0x55c4, 0)),
            full('hdlr', 0, u32(0), ascii('vide'), none(12), ascii('Video\0')),
            box('minf', full('vmhd', 1, none(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
              box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, samples.length, each)),
                full('stss', 0, u32(keys.length, ...keys)), full('stsc', 0, u32(1, 1, samples.length, 1)),
                full('stsz', 0, u32(0, samples.length, ...samples.map((s) => s.bytes.length))),
                full('stco', 0, u32(1, start))))))) // prettier-ignore
    const type = box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41')),
      data = samples.map((s) => s.bytes)
    return join(
      type,
      index(type.length + index(0).length + 8),
      u32(8 + data.reduce((n, b) => n + b.length, 0)),
      ascii('mdat'),
      ...data,
    )
  }

  // ---------------------------------------------------------------- what the script asks for

  /** The picture in 32 columns, its spread of light, and a number for all of its points. */
  function measure(canvas) {
    const { width: w, height: h } = canvas,
      ctx = canvas.getContext('2d', slow),
      data = ctx.getImageData(0, 0, w, h).data,
      cols = 32,
      rows = Math.round((cols * h) / w),
      small = new Float64Array(cols * rows * 3),
      count = new Float64Array(cols * rows),
      colours = new Map()
    let sum = 2166136261,
      clear = 0
    for (let y = 0, a = 0; y < h; y++)
      for (let x = 0; x < w; x++, a += 4) {
        const k = Math.floor((y * rows) / h) * cols + Math.floor((x * cols) / w),
          [r, g, b] = [data[a], data[a + 1], data[a + 2]]
        small[k * 3] += r
        small[k * 3 + 1] += g
        small[k * 3 + 2] += b
        count[k]++
        sum = Math.imul(sum ^ (r | (g << 8) | (b << 16)), 16777619)
        if (data[a + 3] < 250) clear++
        const c = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4)
        colours.set(c, (colours.get(c) ?? 0) + 1)
      }
    const lights = []
    for (let k = 0; k < count.length; k++) {
      for (let j = 0; j < 3; j++) small[k * 3 + j] = Math.round((small[k * 3 + j] / count[k]) * 10) / 10
    }
    for (let a = 0; a < data.length; a += 4 * 97)
      lights.push(data[a] * 0.3 + data[a + 1] * 0.59 + data[a + 2] * 0.11)
    const middle = lights.reduce((n, x) => n + x, 0) / lights.length
    return {
      small: [...small],
      sum: sum >>> 0,
      spread: Math.sqrt(lights.reduce((n, x) => n + (x - middle) ** 2, 0) / lights.length) / 255,
      most: Math.max(...colours.values()) / (w * h),
      colours: colours.size,
      clear: clear / (w * h),
    }
  }
  const files = { png, svg: async (o) => new TextEncoder().encode(svg(o)), mp4: film }
  let ready
  window.artwork = {
    info: { title: piece.title ?? '', kind, size: piece.size, loop: piece.loop ?? 0, seed: piece.seed ?? 1, sliders: piece.sliders ?? {}, pens: kind === 'lines' ? pens : undefined }, // prettier-ignore
    problems,
    paint,
    measure(o) {
      const from = performance.now(),
        canvas = paint({ ...o, read: true })
      const all = measure(canvas)
      const { layers, key, ...facts } = kind === 'lines' ? plan : {}
      return { ...all, ...(kind === 'lines' && facts), ms: performance.now() - from }
    },
    async jpeg(o) {
      const blob = await paint(o).convertToBlob({ type: 'image/jpeg', quality: 0.92 })
      return new Uint8Array(await blob.arrayBuffer())
    },
    /** Makes a file and keeps it. The script takes it in parts. */
    async make(what, o) {
      ready = await files[what](o, (part) => (window.artwork.part = part))
      return ready.length
    },
    take: (from, to) => ready.subarray(from, to),
  }
  if (location.hash === '#plain') return

  // ---------------------------------------------------------------- the wall

  const words = document.documentElement.lang.startsWith('vi')
    ? { no: 'Bản số', next: 'Bản khác', back: 'Bản trước', save: 'Lưu', wait: 'Đang vẽ', stop: 'Dừng', play: 'Chạy', film: 'Phim', keys: 'Phím N: bản khác. H: ẩn chữ. F: toàn màn hình.', wrong: 'Tác phẩm có lỗi:' } // prettier-ignore
    : { no: 'No.', next: 'New seed', back: 'Back', save: 'Save', wait: 'Drawing', stop: 'Stop', play: 'Play', film: 'Film', keys: 'N new seed, H hides the words, F full screen', wrong: 'The piece has an error:' } // prettier-ignore
  const el = (name, more = {}, ...children) => {
    const node = Object.assign(document.createElement(name), more)
    node.append(...children)
    return node
  }
  document.head.append(
    el('style', {
      textContent: `
html{height:100%;background:var(--wall,#d9dcdc);color:var(--ink,#1d2022);transition:background .8s}
body{margin:0;min-height:100%;display:grid;grid-template-columns:auto 232px;gap:44px;align-items:end;justify-content:center;padding:4vh 40px;box-sizing:border-box;font:14px/1.45 'Segoe UI',system-ui,sans-serif}
.piece{display:block;width:min(100vw - 356px,92vh*${width}/${height});aspect-ratio:${width}/${height};box-shadow:0 1px 1px #0004,0 3px 6px #0002,0 18px 40px -8px #0006}
.label{padding-bottom:4px}
.label h1{font:italic 400 25px/1.15 Constantia,'Iowan Old Style',Georgia,serif;margin:0 0 4px}
.label p{margin:0 0 14px}
.label label{display:grid;grid-template-columns:1fr auto;margin:0 0 10px}
.label output{font-variant-numeric:tabular-nums}
.label input[type=range]{grid-column:1/-1;width:100%;margin:6px 0;height:20px;accent-color:var(--ink,#1d2022)}
.label .seed{display:flex;align-items:baseline;gap:7px;margin-bottom:0}
.label .seed input{width:8ch;min-width:0;font:inherit;color:inherit;background:none;border:0;border-bottom:1px solid;border-radius:0;padding:2px 0}
.label nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 18px}
.label button{font:inherit;color:inherit;background:none;border:1px solid;border-radius:3px;padding:0 12px;min-height:36px;cursor:pointer}
.label button.main{background:var(--ink,#1d2022);color:var(--wall,#d9dcdc);border-color:var(--ink,#1d2022);font-weight:600}
.label button:disabled{opacity:.5;cursor:default}
.label button:focus-visible,.label input:focus-visible{outline:2px solid;outline-offset:3px}
.label small{font-size:12.5px;display:block}
.wrong{white-space:pre-wrap;font:13px/1.5 Consolas,monospace;max-width:70ch}
.alone{grid-template-columns:auto;padding:2vh 0;align-items:center}
.alone .label{display:none}
.alone .piece{width:min(100vw,96vh*${width}/${height})}
@media(max-width:760px){body{grid-template-columns:minmax(0,1fr);padding:16px 16px 32px;gap:22px;align-content:start}.piece{width:100%}.label button{min-height:44px;padding:0 16px}.label input[type=range]{height:32px}.label .seed input{font-size:16px}.label .keys{display:none}
.alone{align-content:center}.alone .piece{width:100%}}`,
    }),
  )
  const canvas = el('canvas', { className: 'piece' }),
    label = el('section', { className: 'label' }),
    seedBox = el('input', { inputMode: 'numeric', ariaLabel: words.no }),
    state = el('small', { className: 'keys', textContent: words.keys })
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', piece.title ?? '')
  document.body.append(canvas, label)
  const now = { seed: piece.seed ?? 1, sliders: { ...usual } },
    knobs = {}
  let playing = !!piece.loop && !matchMedia('(prefers-reduced-motion: reduce)').matches,
    clock = 0,
    run = 0,
    sharp = 1

  function read() {
    const q = new URLSearchParams(location.hash.slice(1)),
      seed = Number.parseInt(q.get('seed') ?? piece.seed ?? 1, 10)
    now.seed = Number.isFinite(seed) ? Math.abs(seed) : 1
    for (const [k, s] of Object.entries(piece.sliders ?? {})) {
      const v = Number.parseFloat(q.get(k) ?? s.value)
      now.sliders[k] = Number.isFinite(v) ? clamp(v, s.min, s.max) : s.value
    }
  }
  function write(add) {
    const q = new URLSearchParams({ seed: now.seed })
    for (const [k, v] of Object.entries(now.sliders)) if (v !== usual[k]) q.set(k, v)
    const n = (history.state?.n ?? 0) + (add ? 1 : 0)
    history[add ? 'pushState' : 'replaceState']({ n }, '', '#' + q)
  }
  function tellSliders() {
    seedBox.value = now.seed
    back.disabled = !history.state?.n
    for (const [k, { input, output }] of Object.entries(knobs)) {
      input.value = now.sliders[k]
      output.textContent = now.sliders[k]
    }
  }
  /** The wall takes a quiet tone that fits the picture. */
  function wall() {
    const tiny = new OffscreenCanvas(8, 8).getContext('2d', slow)
    tiny.drawImage(canvas, 0, 0, 8, 8)
    const d = tiny.getImageData(0, 0, 8, 8).data,
      sum = [0, 0, 0]
    for (let i = 0; i < 256; i++) if (i % 4 < 3) sum[i % 4] += d[i] / 64 / 255
    const [l, a, b] = toLab(sum),
      k = Math.min(1, 0.006 / (Math.hypot(a, b) || 1)),
      tone = piece.wall ?? fromLab([l > 0.8 ? 0.8 : 0.91, a * k, b * k]),
      light = lab(tone)[0] > 0.6,
      page = document.documentElement.style
    page.setProperty('--wall', tone)
    page.setProperty('--ink', light ? fromLab([0.22, a * k, b * k]) : fromLab([0.94, a * k, b * k]))
  }
  function fail(e) {
    console.error(e)
    canvas.replaceWith(el('pre', { className: 'wrong', textContent: words.wrong + '\n' + e.message }))
  }
  function size() {
    // While a piece moves, a slow computer gets fewer points instead of fewer pictures.
    const dense = Math.min(devicePixelRatio || 1, 2) * (playing ? sharp : 1)
    canvas.width = Math.max(200, Math.round(canvas.clientWidth * dense))
    canvas.height = Math.round((canvas.width * height) / width)
  }
  /** Draws again. `watch`: the piece grows before the eyes. */
  function show(watch) {
    const mine = ++run,
      o = { ...now, t: clock, fine: playing ? 1 : 2 }
    size()
    try {
      if (piece.loop && playing) return requestAnimationFrame((at) => move(mine, at))
      if (kind === 'lines' && watch) {
        const quiet = plot(o),
          ctx = canvas.getContext('2d'),
          long = quiet.metres * 1000,
          from = performance.now()
        let done = 0
        ctx.reset()
        ctx.fillStyle = paper
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.scale(canvas.width / width, canvas.width / width)
        ctx.lineCap = ctx.lineJoin = 'round'
        wall()
        const draw = (at) => {
          if (mine !== run) return
          const x = clamp((at - from) / 5200),
            next = long * (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) ** 2)
          drawLines(ctx, quiet, done, x === 1 ? Infinity : next)
          done = next
          if (x < 1) requestAnimationFrame(draw)
        }
        return requestAnimationFrame(draw)
      }
      const steps = work(canvas, o)
      const draw = () => {
        if (mine !== run) return
        try {
          const from = performance.now()
          let end
          do end = steps.next().done
          while (!end && performance.now() - from < (watch ? 12 : 60))
          end ? wall() : requestAnimationFrame(draw)
        } catch (e) {
          fail(e)
        }
      }
      draw()
    } catch (e) {
      fail(e)
    }
  }
  let before = 0,
    weight = 0
  function move(mine, at) {
    if (mine !== run || !playing) return
    const gone = before ? Math.min(100, at - before) : 0
    before = at
    clock = (clock + gone / 1000 / piece.loop) % 1
    try {
      for (const _ of work(canvas, { ...now, t: clock, fine: 1 }));
    } catch (e) {
      return fail(e)
    }
    // Slow for a while: fewer points. Quick for a while: more again.
    weight = weight * 0.9 + gone * 0.1
    if (gone && weight > 42 && sharp > 0.35) (([sharp, weight] = [sharp * 0.75, 25]), size())
    if (!document.documentElement.style.getPropertyValue('--wall')) wall()
    requestAnimationFrame((next) => move(mine, next))
  }
  const fresh = () => {
    now.seed = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 99999)
    write(true)
    tellSliders()
    show(true)
  }
  const button = (text, act, main) => el('button', { type: 'button', textContent: text, onclick: act, className: main ? 'main' : '' }) // prettier-ignore

  const slug = (piece.title ?? 'art').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'art' // prettier-ignore
  async function save(what, type) {
    const buttons = [...label.querySelectorAll('button')]
    buttons.forEach((b) => (b.disabled = true))
    const was = playing
    playing = false
    try {
      state.className = ''
      state.textContent = words.wait + ' ...'
      await new Promise((ok) => setTimeout(ok, 60))
      const wide = what === 'mp4' ? 1080 : Math.round(width >= height ? 5000 : (5000 * width) / height)
      const bytes = await files[what]({ ...now, width: wide, t: clock }, (part) => (state.textContent = `${words.wait} ${Math.round(part * 100)}%`)) // prettier-ignore
      const link = el('a', { href: URL.createObjectURL(new Blob([bytes], { type })), download: `${slug}-${now.seed}.${what}` }) // prettier-ignore
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      state.textContent = link.download
    } catch (e) {
      state.textContent = e.message
    }
    buttons.forEach((b) => (b.disabled = false))
    tellSliders()
    playing = was
    before = 0
    show()
  }
  const back = button(words.back, () => history.back())
  const files_ = el(
    'nav',
    {},
    button('PNG', () => save('png', 'image/png')),
  )
  if (kind === 'lines') files_.append(button('SVG', () => save('svg', 'image/svg+xml')))
  if (piece.loop) {
    const stop = button(playing ? words.stop : words.play, () => {
      playing = !playing
      before = 0
      stop.textContent = playing ? words.stop : words.play
      show()
    })
    files_.append(
      button(words.film, () => save('mp4', 'video/mp4')),
      stop,
    )
  }
  if (piece.title) label.append(el('h1', { textContent: piece.title }))
  if (piece.about) label.append(el('p', { textContent: piece.about }))
  label.append(
    el('label', { className: 'seed' }, words.no, seedBox),
    el('nav', {}, button(words.next, fresh, true), back),
  )
  for (const [k, s] of Object.entries(piece.sliders ?? {})) {
    const input = el('input', {
        type: 'range',
        min: s.min,
        max: s.max,
        step: s.step ?? (s.max - s.min) / 100,
      }),
      output = el('output')
    knobs[k] = { input, output }
    input.oninput = () => {
      now.sliders[k] = Number(input.value)
      tellSliders()
      show()
    }
    input.onchange = () => write()
    label.append(el('label', {}, s.label ?? k, output, input))
  }
  label.append(files_, state)
  seedBox.onchange = () => {
    now.seed = Math.abs(Number.parseInt(seedBox.value, 10)) || 1
    write(true)
    tellSliders()
    show(true)
  }
  addEventListener('popstate', () => (read(), tellSliders(), show()))
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target === seedBox) return
    const key = e.key.toLowerCase()
    if (key === 'n') fresh()
    if (key === 'h') (document.body.classList.toggle('alone'), show())
    if (key === 'f')
      document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
  })
  let late
  addEventListener('resize', () => {
    clearTimeout(late)
    late = setTimeout(show, 150)
  })
  read()
  tellSliders()
  show(true)
})()
