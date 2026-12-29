/*
 * A small company of actors for stories: people, animals and creatures with joints, made from a few
 * numbers and colours. They walk, gesture, blink and speak, and all of it follows from the time alone.
 * The look is ours: flat paint with a dry brush, a loose ink line, and one light for the whole scene.
 *
 *   cast.people({ mai: { ... }, bo: { ... } })   who plays
 *   cast.shot('ID', { set, light, camera, mai: '0 walk 700; 2 wave happy' })   one section of the page
 */
window.cast = (() => {
  const TAU = Math.PI * 2
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const mix = (a, b, x) => a + (b - a) * x
  const rad = (d) => (d * Math.PI) / 180
  const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x))
  /** A number from 0 to 1 that is always the same for the same input. */
  const luck = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  /** Soft noise from -1 to 1. */
  const noise = (x, seed = 0) => {
    const i = Math.floor(x),
      f = x - i
    return mix(luck(i + seed * 57.3), luck(i + 1 + seed * 57.3), f * f * (3 - 2 * f)) * 2 - 1
  }
  /** Starts with a small move the other way, goes a little too far, and settles. */
  const act = (x, back = 0.09, over = 1) => {
    if (x <= 0) return 0
    if (x < 0.2) return -back * Math.sin((x / 0.2) * Math.PI)
    const y = (x - 0.2) / 0.8
    if (y >= 1.6) return 1
    return 1 - Math.exp(-5.2 * y) * Math.cos(y * 6.4 * over) * (1 - smooth(y / 1.6))
  }

  // ---------------------------------------------------------------- colour

  const parse = (c) => {
    const n = parseInt(c.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16)
    return [n >> 16, (n >> 8) & 255, n & 255]
  }
  const css = (r) =>
    '#' +
    r
      .map((x) =>
        Math.round(clamp(x, 0, 255))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  const blend = (a, b, x) => {
    const [p, q] = [parse(a), parse(b)]
    return css(p.map((v, i) => mix(v, q[i], x)))
  }
  const ink = (c) => blend(c, '#21162b', 0.68)
  const dark = (c, x = 0.25) => blend(c, '#2b1a4a', x)
  const pale = (c, x = 0.3) => blend(c, '#fff4dc', x)

  // ---------------------------------------------------------------- the brush

  let ctx,
    boil = 0,
    line = 2.4,
    detail = 5,
    count = 0
  const tile = (size, draw) => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    draw(c.getContext('2d'), size)
    return c
  }
  /** Streaks of a dry brush, light and dark, that repeat without a seam. */
  const streaks = tile(512, (g, size) => {
    for (let i = 0; i < 1500; i++) {
      const x = luck(i) * size,
        y = luck(i + 0.3) * size,
        long = 26 + luck(i + 0.6) * 120,
        turn = -0.5 + (luck(i + 0.9) - 0.5) * 0.35
      g.strokeStyle =
        luck(i + 0.7) > 0.45
          ? `rgba(20,8,40,${0.05 + luck(i + 0.2) * 0.07})`
          : `rgba(255,246,225,${0.06 + luck(i + 0.4) * 0.1})`
      g.lineWidth = 0.6 + luck(i + 0.8) * 2.2
      for (const dx of [-size, 0, size])
        for (const dy of [-size, 0, size]) {
          g.beginPath()
          g.moveTo(x + dx, y + dy)
          g.lineTo(x + dx + Math.cos(turn) * long, y + dy + Math.sin(turn) * long)
          g.stroke()
        }
    }
  })
  const specks = tile(256, (g, size) => {
    const data = g.createImageData(size, size)
    for (let i = 0; i < data.data.length; i += 4) {
      const v = luck(i * 0.37) > 0.5 ? 255 : 0
      data.data.set([v, v, v, luck(i * 0.91) * 26], i)
    }
    g.putImageData(data, 0, 0)
  })

  /** A closed or open curve through points, as many small steps. */
  function curve(points, closed = true, step = detail) {
    const out = [],
      n = points.length
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const at = (k) => points[closed ? (k + n) % n : clamp(k, 0, n - 1)]
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      const parts = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step))
      for (let k = 0; k < parts; k++) {
        const t = k / parts,
          t2 = t * t,
          t3 = t2 * t
        out.push(
          [0, 1].map(
            (j) =>
              0.5 *
              (2 * b[j] +
                (c[j] - a[j]) * t +
                (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 +
                (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3),
          ),
        )
      }
    }
    if (!closed) out.push(points[n - 1])
    return out
  }
  /** Moves a line a little, as a hand would. A part of it changes with every new drawing. */
  function wobble(path, closed, much = 1) {
    const seed = count++,
      n = path.length
    let along = 0
    return path.map(([x, y], i) => {
      const [a, b] = [path[(i - 1 + n) % n], path[(i + 1) % n]]
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        long = Math.hypot(dx, dy) || 1
      along += long / 2
      const edge = closed ? Math.min(1, i / 6, (n - i) / 6) : 1
      const off =
        (noise(along / 46, seed) * 0.55 + noise(along / 38, seed + 100 + boil * 7) * 0.45) *
        line *
        much *
        edge
      return [x - (dy / long) * off, y + (dx / long) * off]
    })
  }
  function trace(path, closed = true) {
    ctx.beginPath()
    path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    if (closed) ctx.closePath()
  }
  /** An ink line that swells and gets thin, and sometimes runs dry. */
  function stroke(path, color, width = 1, closed = false, dry = true) {
    const seed = count++,
      n = path.length
    if (n < 3) return
    const left = [],
      right = []
    let along = 0
    const flush = () => {
      if (left.length > 1) {
        ctx.beginPath()
        left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        for (const [x, y] of right.reverse()) ctx.lineTo(x, y)
        ctx.fill()
      }
      left.length = right.length = 0
    }
    ctx.fillStyle = color
    for (let i = 0; i < n + (closed ? 1 : 0); i++) {
      const p = path[i % n],
        a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
        b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        long = Math.hypot(dx, dy) || 1
      along += long / 2
      const press = 0.62 + noise(along / 70, seed + 3) * 0.42
      const end = closed ? 1 : Math.min(1, (i + 0.4) / 5, (n - i - 0.6) / 5)
      if (dry && press < 0.27) {
        flush()
        continue
      }
      const h = (line * width * press * end) / 2 + 0.2
      left.push([p[0] - (dy / long) * h, p[1] + (dx / long) * h])
      right.push([p[0] + (dy / long) * h, p[1] - (dx / long) * h])
    }
    flush()
  }
  /** A painted shape with its ink line. */
  function shape(points, fill, { edge = 1, closed = true, raw = false, inside } = {}) {
    const path = wobble(raw ? points : curve(points, closed), closed)
    ctx.fillStyle = fill
    trace(path)
    ctx.fill()
    if (inside) {
      ctx.save()
      ctx.clip()
      inside()
      ctx.restore()
    }
    if (edge) stroke(path, ink(fill), edge, true)
    return path
  }
  const oval = (x, y, rx, ry, turn = 0, n = 10) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU,
        [px, py] = [Math.cos(a) * rx, Math.sin(a) * ry]
      return [
        x + px * Math.cos(turn) - py * Math.sin(turn),
        y + px * Math.sin(turn) + py * Math.cos(turn),
      ]
    })
  /** The outline of something long, from its middle line and its widths: a leg, a sleeve, a tail. */
  function tube(list, round = [1, 1]) {
    const left = [],
      right = [],
      n = list.length
    list.forEach(([x, y, w], i) => {
      const a = list[Math.max(0, i - 1)],
        b = list[Math.min(n - 1, i + 1)]
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        long = Math.hypot(dx, dy) || 1
      left.push([x - (dy / long) * w, y + (dx / long) * w])
      right.unshift([x + (dy / long) * w, y - (dx / long) * w])
    })
    const cap = (p, q, w) => {
      const long = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1
      return [p[0] + ((p[0] - q[0]) / long) * w, p[1] + ((p[1] - q[1]) / long) * w]
    }
    return [
      ...left,
      ...(round[1] ? [cap(list[n - 1], list[n - 2], list[n - 1][2] * round[1])] : []),
      ...right,
      ...(round[0] ? [cap(list[0], list[1], list[0][2] * round[0])] : []),
    ]
  }
  /** Where the elbow or the knee is, when both ends are known. */
  function joint([ax, ay], [bx, by], one, two, way) {
    let dx = bx - ax,
      dy = by - ay,
      long = Math.hypot(dx, dy) || 1e-6
    const most = (one + two) * 0.995
    if (long > most) {
      bx = ax + (dx / long) * most
      by = ay + (dy / long) * most
      ;[dx, dy, long] = [bx - ax, by - ay, most]
    }
    const a = (one * one - two * two + long * long) / (2 * long),
      h = Math.sqrt(Math.max(0, one * one - a * a)) * way
    return { mid: [ax + (dx * a - dy * h) / long, ay + (dy * a + dx * h) / long], end: [bx, by] }
  }

  // ---------------------------------------------------------------- faces

  /** brow: height inside, outside; lid: closed from above; low: cheek pushes up; eye: size;
   *  smile -1..1; open: mouth; tilt, nod: head; lift: shoulders; red: cheeks */
  const calm = {
    browIn: 0.36,
    browOut: 0.12,
    lid: 0,
    low: 0,
    eye: 1,
    smile: 0.25,
    open: 0,
    tilt: 0,
    nod: 0,
    lift: 0,
    red: 0.35,
    tear: 0,
    skew: 0,
    bounce: 0,
    tremble: 0,
  }
  const feelings = {
    calm,
    happy: { browIn: 0.35, browOut: 0.3, low: 0.35, smile: 0.95, red: 0.7 },
    laughing: {
      browIn: 0.6,
      browOut: 0.4,
      lid: 1,
      low: 1,
      smile: 1,
      open: 0.75,
      nod: -8,
      lift: 0.35,
      red: 0.9,
      bounce: 1,
    },
    sad: {
      browIn: 0.75,
      browOut: -0.55,
      lid: 0.34,
      eye: 0.95,
      smile: -0.75,
      tilt: 5,
      nod: 11,
      lift: -0.35,
      red: 0.2,
    },
    crying: {
      browIn: 0.95,
      browOut: -0.6,
      lid: 0.6,
      smile: -1,
      open: 0.3,
      tilt: 6,
      nod: 12,
      lift: 0.3,
      red: 0.6,
      tear: 1,
      bounce: 0.35,
    },
    angry: {
      browIn: -0.95,
      browOut: 0.5,
      lid: 0.26,
      low: 0.2,
      smile: -0.7,
      nod: 5,
      lift: 0.4,
      red: 0.8,
    },
    surprised: {
      browIn: 1.1,
      browOut: 1.1,
      lid: 0,
      eye: 1.32,
      smile: 0.05,
      open: 0.55,
      nod: -6,
      lift: 0.4,
    },
    scared: {
      browIn: 1.15,
      browOut: -0.1,
      lid: 0,
      eye: 1.25,
      smile: -0.55,
      open: 0.22,
      nod: 3,
      lift: 0.9,
      red: 0.05,
      tremble: 1,
    },
    thinking: { browIn: 0.42, browOut: 0.12, skew: 0.55, lid: 0.12, smile: -0.12, tilt: 9, nod: -5 },
    tired: {
      browIn: 0.15,
      browOut: -0.35,
      lid: 0.62,
      smile: -0.1,
      tilt: 6,
      nod: 8,
      lift: -0.5,
      red: 0.15,
    },
    shy: { browIn: 0.6, browOut: -0.1, lid: 0.3, smile: 0.5, tilt: 10, nod: 10, lift: 0.55, red: 1 },
    proud: {
      browIn: 0.25,
      browOut: 0.35,
      lid: 0.45,
      low: 0.2,
      smile: 0.75,
      nod: -11,
      lift: 0.1,
      red: 0.5,
    },
    sly: { browIn: -0.1, browOut: 0.35, skew: 0.7, lid: 0.32, low: 0.3, smile: 0.75, tilt: -7 },
    loving: { browIn: 0.7, browOut: 0.1, lid: 0.25, low: 0.45, eye: 1.08, smile: 0.8, tilt: 8, red: 1 },
  }
  for (const [name, f] of Object.entries(feelings)) feelings[name] = { ...calm, ...f }

  // ---------------------------------------------------------------- poses

  /** Arms: angle from hanging down (90 forward, 180 up, less than 0 backward), how far it reaches,
   *  and the hand. lean: whole body; bend: back; low: knees; hip: weight to one side; wide: feet. */
  const still = {
    near: [6, 0.97],
    far: [10, 0.97],
    hands: ['rest', 'rest'],
    lean: 0,
    bend: 0,
    low: 0,
    hip: 0,
    wide: 1,
    sit: 0,
    up: 0,
    twist: 0,
  }
  const poses = {
    stand: {},
    relax: { near: [-6, 0.95], far: [14, 0.93], hip: 0.5, bend: 2 },
    wave: { near: [6, 0.95], far: [152, 0.9], hands: ['rest', 'open'], lean: 2, hip: -0.4, shake: 1 },
    point: { near: [10, 0.93], far: [88, 1], hands: ['rest', 'point'], lean: 5, bend: -2, wide: 1.25 },
    show: { near: [-20, 0.85], far: [72, 0.92], hands: ['rest', 'open'], lean: 3, hip: 0.3 },
    shrug: {
      near: [-52, 0.72],
      far: [58, 0.72],
      hands: ['open', 'open'],
      bend: 2,
      flip: [1, 0],
      raise: 0.9,
    },
    think: { near: [34, 0.62], far: [128, 0.5], hands: ['fist', 'fist'], bend: 5, hip: 0.6 },
    hips: {
      near: [-14, 0.68],
      far: [16, 0.68],
      hands: ['fist', 'fist'],
      bend: -6,
      wide: 1.35,
      flip: [0, 1],
    },
    cross: { near: [56, 0.52], far: [62, 0.48], hands: ['fist', 'fist'], bend: -4, wide: 1.2 },
    cheer: {
      near: [-158, 0.97],
      far: [160, 0.97],
      hands: ['open', 'open'],
      lean: -4,
      bend: -6,
      wide: 1.4,
    },
    clap: { near: [84, 0.62], far: [90, 0.58], hands: ['open', 'open'], bend: -2, clap: 1 },
    hug: { near: [70, 0.8], far: [82, 0.86], hands: ['open', 'open'], lean: 7, bend: 5 },
    give: { near: [48, 0.8], far: [74, 0.88], hands: ['open', 'open'], lean: 6, bend: 3 },
    hide: {
      near: [140, 0.42],
      far: [136, 0.46],
      hands: ['open', 'open'],
      bend: 14,
      low: 0.24,
      lean: -3,
    },
    cover: { near: [146, 0.4], far: [140, 0.42], hands: ['open', 'open'], bend: 8, low: 0.06 },
    recoil: {
      near: [58, 0.6],
      far: [76, 0.72],
      hands: ['open', 'open'],
      lean: -13,
      bend: -6,
      low: 0.1,
      wide: 1.5,
    },
    slump: { near: [14, 0.97], far: [18, 0.97], bend: 17, low: 0.08 },
    crouch: { near: [40, 0.8], far: [58, 0.86], lean: 12, bend: 16, low: 0.5, wide: 1.5 },
    reach: {
      near: [30, 0.8],
      far: [120, 1],
      hands: ['rest', 'open'],
      lean: 9,
      bend: -4,
      up: 1,
      wide: 1.2,
    },
    lookout: { near: [-12, 0.9], far: [140, 0.5], hands: ['rest', 'open'], lean: 7, bend: 3, up: 0.5 },
    sit: { near: [24, 0.82], far: [30, 0.82], sit: 1, bend: 5 },
    listen: { near: [2, 0.95], far: [134, 0.5], hands: ['rest', 'open'], lean: 6, hip: 0.4 },
    hold: { near: [44, 0.72], far: [66, 0.72], hands: ['fist', 'fist'], bend: -1 },
    lantern: { near: [4, 0.95], far: [96, 0.86], hands: ['rest', 'fist'], bend: -3 },
    shelter: { near: [6, 0.95], far: [70, 0.56], hands: ['rest', 'fist'], bend: 2 },
  }
  for (const [name, p] of Object.entries(poses))
    poses[name] = { shake: 0, clap: 0, raise: 0, ...still, ...p }

  // ---------------------------------------------------------------- the figures

  /** What a kind of figure starts with. Everything can be changed in `cast.people`. */
  const kinds = {
    person: { head: 23, legs: 41, wide: 13, arm: 35, eyes: 'dot', nose: 'button', skin: '#e8b48c' },
    child: { head: 37, legs: 25, wide: 14, arm: 27, eyes: 'dot', nose: 'button', skin: '#f0bd95' },
    old: { head: 27, legs: 34, wide: 15, arm: 34, eyes: 'dot', nose: 'long', skin: '#e3a985', stoop: 9 },
    cat: {
      head: 34,
      legs: 26,
      wide: 12,
      arm: 27,
      eyes: 'dot',
      ears: 'point',
      muzzle: 0.42,
      tail: 'long',
      skin: '#e08a45',
      belly: '#fbe6c8',
    },
    fox: {
      head: 33,
      legs: 28,
      wide: 12,
      arm: 28,
      eyes: 'dot',
      ears: 'point',
      muzzle: 0.56,
      tail: 'brush',
      skin: '#d9622b',
      belly: '#fff0da',
    },
    dog: {
      head: 33,
      legs: 26,
      wide: 14,
      arm: 28,
      eyes: 'dot',
      ears: 'flop',
      muzzle: 0.62,
      tail: 'short',
      skin: '#b98a5e',
      belly: '#f1dcc0',
    },
    bear: {
      head: 30,
      legs: 23,
      wide: 21,
      arm: 32,
      eyes: 'dot',
      ears: 'round',
      muzzle: 0.5,
      tail: 'puff',
      skin: '#7d5138',
      belly: '#c99b72',
    },
    rabbit: {
      head: 31,
      legs: 26,
      wide: 12.5,
      arm: 26,
      eyes: 'dot',
      ears: 'tall',
      muzzle: 0.34,
      tail: 'puff',
      skin: '#cfc4bb',
      belly: '#fff6ea',
    },
    mouse: {
      head: 38,
      legs: 20,
      wide: 13,
      arm: 24,
      eyes: 'dot',
      ears: 'big',
      muzzle: 0.4,
      tail: 'thin',
      skin: '#9d97a6',
      belly: '#e9dfe2',
    },
    bird: {
      head: 34,
      legs: 22,
      wide: 15,
      arm: 30,
      eyes: 'round',
      beak: '#f2a33a',
      tail: 'feathers',
      skin: '#3f7fa8',
      belly: '#f6e8cf',
      wings: true,
    },
    beast: {
      head: 34,
      legs: 15,
      wide: 27,
      arm: 46,
      eyes: 'round',
      beast: true,
      ears: 'none',
      horns: 'stub',
      skin: '#8a5a72',
      belly: '#e0ad8d',
      fur: 1,
      tail: 'puff',
    },
  }
  const wear = {
    hair: null,
    hairColor: '#3a2620',
    top: null,
    topColor: '#d8574a',
    bottom: null,
    bottomColor: '#38507a',
    shoes: '#33262b',
    pattern: null,
    patternColor: null,
    scarf: null,
    glasses: null,
    beard: null,
    hat: null,
    hatColor: null,
    horns: null,
    cheeks: true,
  }

  function figure(name, given) {
    const kind = kinds[given.kind ?? 'person']
    if (!kind)
      throw Error(
        `cast.people: ${name} has the kind "${given.kind}". There are: ${Object.keys(kinds).join(', ')}.`,
      )
    const f = { name, height: 520, round: 1, ...wear, ...kind, ...given }
    f.seed = [...name].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 997
    f.brow ??= dark(f.hairColor && f.hair ? f.hairColor : f.skin, 0.55)
    f.torso = 100 - f.legs - f.head * (f.beast ? 0.72 : 0.94)
    return f
  }
  /** Small spikes along an outline, for fur and feathers. */
  function shaggy(path, much, long = 17) {
    let along = 0
    return path.map(([x, y], i) => {
      const [a, b] = [path[(i - 1 + path.length) % path.length], path[(i + 1) % path.length]]
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        size = Math.hypot(dx, dy) || 1
      along += (size / 2) * (1 + noise(i / 17, 5) * 0.55)
      const k = along / long,
        f = k - Math.floor(k)
      const off =
        (f < 0.7 ? (f / 0.7) ** 1.5 : (1 - f) / 0.3) * much * (0.25 + luck(Math.floor(k)) * 1.1)
      return [x + (dy / size) * off, y - (dx / size) * off]
    })
  }

  /** Draws one figure in one moment. `s` says where every part is. */
  function drawFigure(f, s) {
    const u = f.height / 100,
      d = s.turn < 0 ? -1 : 1,
      side = Math.abs(s.turn),
      p = s.pose,
      e = s.face
    line = clamp(f.height / 230, 1.2, 4.4)
    count = f.seed * 100
    const at = (x, y) => [s.x + d * x * u, s.y + y * u]
    const world = (list) => list.map(([x, y]) => at(x, y))
    const tall = 1 + s.stretch,
      flat = 1 / Math.sqrt(tall)
    const fur = f.fur ? 1.5 * u : 0
    const paint = (points, fill, more = {}) => {
      if (!more.hair) return shape(world(points), fill, more)
      return shape(shaggy(curve(world(points)), more.hair * u, 3.4 * u), fill, { ...more, raw: true })
    }

    const hands = []
    // The skeleton, from the feet up. x is forward, y is down, one unit is a hundredth of the height.
    const wide = f.wide * flat
    const down = p.low * f.legs * 0.62 + s.dip
    const hipY = -mix((f.legs - down) * tall, s.seat / u + f.wide * 0.35, p.sit)
    const lean = rad(p.lean + (f.stoop ?? 0) * 0.4),
      bend = rad(p.bend + (f.stoop ?? 0))
    const hip = [Math.sin(lean) * f.legs * 0.4 + p.hip * 2.2, hipY]
    const half = (f.torso * tall) / 2
    const waist = [hip[0] + Math.sin(lean) * half, hip[1] - Math.cos(lean) * half]
    const neck = [waist[0] + Math.sin(lean + bend) * half, waist[1] - Math.cos(lean + bend) * half]
    const across = [Math.cos(lean + bend), Math.sin(lean + bend)]
    const raise = (e.lift + p.raise) * 1.6
    const shoulder = (k) => [
      neck[0] + across[0] * k * wide * 0.74 + Math.sin(lean + bend) * -f.torso * 0.13,
      neck[1] + across[1] * k * wide * 0.74 + f.torso * 0.13 - raise,
    ]
    const R = f.head / 2,
      headTurn = lean + bend * 0.55 + rad(e.tilt * 0.7 + s.headTilt)
    const lift = f.beast ? R * 0.28 : R * 0.86
    const head = [
      neck[0] + Math.sin(headTurn) * lift + side * R * 0.1,
      neck[1] - Math.cos(headTurn) * lift - raise * 0.4,
    ]

    // Feet: planted on the ground unless a step moves them.
    const gap = Math.min(wide * 0.52, 8) * p.wide
    const foot = (k) => {
      const w = k < 0 ? s.near : s.far
      const rest = [
        k * gap + (p.sit ? p.sit * f.legs * (s.seat > 20 ? 0.5 : 0.92) : 0) + 1,
        -s.legLift * 4,
        s.air * 24,
      ]
      return w ? [mix(rest[0], w[0], w[3]), mix(rest[1], w[1], w[3]), mix(rest[2], w[2], w[3])] : rest
    }
    const longDress = f.top === 'coat' || f.top === 'dress'
    const legColor = f.bottom
      ? f.bottomColor
      : longDress || f.top
        ? f.bottom === null && !kinds[f.kind]?.muzzle && !f.beast
          ? f.bottomColor
          : f.skin
        : f.skin
    const bare = f.beast || (!f.bottom && f.skin === legColor)
    function leg(k) {
      const [x, y, turn] = foot(k)
      const top = [hip[0] + k * wide * 0.36, hip[1] + 1]
      const thick = (f.legWide ?? (f.beast ? 7.4 : bare ? 4.3 : 4.6)) * (0.9 + f.wide / 130)
      const ankle = [x - 1, y - 3.6]
      const { mid, end } = joint(top, ankle, (f.legs - 4.2) * 0.5, (f.legs - 4.2) * 0.5, -1)
      const color = k > 0 ? dark(legColor, 0.16) : legColor
      paint(
        tube(
          [
            [top[0], top[1] - 2, thick * 1.15],
            [mix(top[0], mid[0], 0.6), mix(top[1], mid[1], 0.6), thick * 1.06],
            [mid[0], mid[1], thick * 0.97],
            [mix(mid[0], end[0], 0.6), mix(mid[1], end[1], 0.6), thick * 0.88],
            [end[0], end[1] + 1, thick * (bare ? 0.82 : 0.98)],
          ],
          [0.4, 0.2],
        ),
        color,
        { hair: f.beast ? 0.9 : 0 },
      )
      if (f.boots && !bare) {
        const rubber = k > 0 ? dark(f.shoes, 0.16) : f.shoes
        paint(
          tube(
            [
              [mix(mid[0], end[0], 0.05), mix(mid[1], end[1], 0.05), thick * 1.22],
              [mix(mid[0], end[0], 0.5), mix(mid[1], end[1], 0.5), thick * 1.12],
              [end[0], end[1] + 1.4, thick * 1.08],
            ],
            [0.1, 0.2],
          ),
          rubber,
        )
      }
      // The shoe or the paw turns around the ankle.
      const a = rad(turn),
        long = f.footLong ?? (f.beast ? 13 : bare ? 9.5 : 10.5)
      const place = ([px, py]) => [
        end[0] + px * Math.cos(a) - py * Math.sin(a),
        end[1] + px * Math.sin(a) + py * Math.cos(a),
      ]
      const shoe = bare ? dark(f.skin, 0.18) : f.shoes
      const h = f.beast ? 6 : 5.2
      paint(
        [
          [-3.6, -1.6],
          [-4.2, 2],
          [-3.6, h - 1.5],
          [0, h - 1.2],
          [long * 0.55, h - 1.2],
          [long * 0.82, h - 1.6],
          [long * 0.86, h - 4.2],
          [long * 0.55, h - 6.4],
          [3.6, -1.8],
          [0, -2.6],
        ].map(place),
        k > 0 ? dark(shoe, 0.16) : shoe,
      )
      if (!bare && f.sole !== false)
        stroke(
          curve(
            world(
              [
                [-3.6, h - 2.3],
                [long * 0.35, h - 2.1],
                [long * 0.8, h - 2.6],
              ].map(place),
            ),
            false,
          ),
          pale(f.shoes, 0.55),
          0.9,
          false,
          false,
        )
    }

    function arm(k) {
      const [angle, reach] = k < 0 ? p.near : p.far,
        hand = p.hands[k < 0 ? 0 : 1]
      const a = rad(angle + (k > 0 ? s.wave : 0) + s.swing * k * -1),
        from = shoulder(k)
      const far = f.arm * reach
      const to = [from[0] + Math.sin(a) * far, from[1] + Math.cos(a) * far]
      const flip = 1 - 2 * (p.flip?.[k < 0 ? 0 : 1] ?? 0)
      const { mid, end } = joint(from, to, f.arm * 0.5, f.arm * 0.5, flip)
      hands.push(at(...end), at(...mid))
      const covered = f.top && f.sleeves !== 'none'
      const color = covered ? f.topColor : f.skin,
        tone = k > 0 ? dark(color, 0.16) : color,
        skin = k > 0 ? dark(f.skin, 0.14) : f.skin
      const thick = f.armWide ?? (f.beast ? 6 : covered ? 4.4 : 3.3)
      const along = Math.atan2(end[1] - mid[1], end[0] - mid[0])
      const go = (x, y) => [
        end[0] + x * Math.cos(along) - y * Math.sin(along),
        end[1] + x * Math.sin(along) + y * Math.cos(along),
      ]
      const palm = f.palm ?? (f.beast ? 5.4 : f.kind === 'child' ? 3.7 : 3.2)
      if (f.wings) {
        // A wing instead of an arm: long feathers hang from it.
        const tip = go(palm * 2.6, 0)
        paint(
          [
            from,
            [mix(from[0], mid[0], 0.6), mix(from[1], mid[1], 0.6) - 2.4],
            [mid[0], mid[1] - 2],
            tip,
            go(-1, palm * 1.5),
            go(-f.arm * 0.2, palm * 2.5),
            [mix(from[0], mid[0], 0.8), mix(from[1], mid[1], 0.8) + 7],
            [from[0] - 1, from[1] + 7],
          ],
          tone,
          { hair: 1.3 },
        )
        return
      }
      // Fingers first, so that the palm covers where they begin.
      if (!f.beast && (hand === 'open' || hand === 'point')) {
        const fingers =
          hand === 'open'
            ? [
                [-0.55, 0.9],
                [-0.16, 1.12],
                [0.2, 1.1],
                [0.55, 0.9],
              ]
            : [[-0.12, 1.45]]
        for (const [turn, long] of fingers) {
          const spread = turn * (0.8 + Math.abs(s.wave) / 60)
          paint(
            tube(
              [
                [...go(palm * 0.4, palm * turn * 1.1), palm * 0.34],
                [...go(palm * (0.7 + long * 0.6), palm * (turn * 1.1 + spread * 0.4)), palm * 0.31],
                [...go(palm * (0.8 + long), palm * (turn * 1.1 + spread * 0.7)), palm * 0.27],
              ],
              [0, 1],
            ),
            skin,
            { edge: 0.8 },
          )
        }
      }
      const thumb = hand === 'open' ? [1.0, -1.5] : hand === 'fist' ? [0.7, -0.95] : [0.95, -0.85]
      paint(
        tube(
          [
            [...go(palm * 0.1, -palm * 0.3), palm * 0.42],
            [...go(palm * thumb[0], palm * thumb[1]), palm * 0.33],
          ],
          [0, 1],
        ),
        skin,
        { edge: 0.8 },
      )
      const longPalm = hand === 'rest' ? 1.35 : hand === 'fist' ? 1 : 1.05
      paint(oval(...go(palm * 0.62, 0), palm * longPalm, palm * 0.95, along, 9), skin, {
        hair: f.beast ? 0.8 : 0,
      })
      if (f.beast)
        for (const x of [-0.5, 0, 0.5])
          stroke(
            curve(world([go(palm * 1.2, palm * x), go(palm * 1.85, palm * x * 1.1)]), false),
            ink(f.skin),
            1,
            false,
            false,
          )
      const cuff = covered
        ? [
            mix(mid[0], end[0], f.sleeves === 'short' ? -0.35 : 0.9),
            mix(mid[1], end[1], f.sleeves === 'short' ? -0.35 : 0.9),
          ]
        : end
      if (f.sleeves === 'short' && covered)
        paint(
          tube(
            [
              [mid[0], mid[1], 2.9],
              [mix(mid[0], end[0], 0.5), mix(mid[1], end[1], 0.5), 2.7],
              [...end, 2.4],
            ],
            [0.5, 0.2],
          ),
          skin,
        )
      const middle =
        f.sleeves === 'short' && covered ? [mix(from[0], mid[0], 0.55), mix(from[1], mid[1], 0.55)] : mid
      paint(
        tube(
          [
            [from[0], from[1], thick * 1.02],
            [mix(from[0], middle[0], 0.55), mix(from[1], middle[1], 0.55), thick * 1.03],
            [middle[0], middle[1], thick * 0.98],
            [mix(middle[0], cuff[0], 0.5), mix(middle[1], cuff[1], 0.5), thick * 0.95],
            [cuff[0], cuff[1], thick * (covered ? 1.02 : 0.74)],
          ],
          [0.8, 0.16],
        ),
        tone,
        { hair: f.beast ? 1 : 0 },
      )
      if (s.holds && k > 0) s.holds(go(palm * 0.7, 0), at, u, d)
    }

    function tail() {
      if (!f.tail) return
      const sway = Math.sin(s.t * 2.6 + f.seed) * 4 + s.drag * -14
      const o = [hip[0] - wide * 0.7, hip[1] - 1]
      const c = dark(f.skin, 0.1)
      if (f.tail === 'puff')
        return paint(oval(o[0] - 2, o[1] - 1, 4.6, 4.2), pale(f.skin, 0.35), { hair: 1.2 })
      if (f.tail === 'short')
        return paint(
          tube(
            [
              [...o, 2.6],
              [o[0] - 5, o[1] - 5 - sway * 0.3, 2.3],
              [o[0] - 8, o[1] - 12 - sway, 1.6],
            ],
            [0, 1],
          ),
          c,
        )
      if (f.tail === 'thin')
        return paint(
          tube(
            [
              [...o, 1.3],
              [o[0] - 9, o[1] + 6, 1.2],
              [o[0] - 19, o[1] + 2 - sway * 0.4, 1],
              [o[0] - 25, o[1] - 9 - sway, 0.6],
            ],
            [0, 1],
          ),
          '#d99a9a',
        )
      if (f.tail === 'long')
        return paint(
          tube(
            [
              [...o, 2.6],
              [o[0] - 9, o[1] + 3, 2.6],
              [o[0] - 17, o[1] - 5 - sway * 0.4, 2.5],
              [o[0] - 17 - sway * 0.4, o[1] - 19 - sway * 0.4, 2.3],
              [o[0] - 12 - sway, o[1] - 27, 1.7],
            ],
            [0, 1],
          ),
          c,
        )
      if (f.tail === 'feathers')
        return paint(
          [
            [o[0] + 5, o[1] - 5],
            [o[0] - 9, o[1] - 1 - sway * 0.3],
            [o[0] - 15, o[1] + 6 - sway * 0.4],
            [o[0] - 8, o[1] + 7],
            [o[0] + 4, o[1] + 5],
          ],
          c,
          { hair: 1.4 },
        )
      // A brush: thick in the middle, with a pale tip.
      const list = [
        [...o, 2.4],
        [o[0] - 9, o[1] + 5, 5],
        [o[0] - 20, o[1] + 2 - sway * 0.4, 7.2],
        [o[0] - 28, o[1] - 9 - sway * 0.8, 6],
        [o[0] - 31, o[1] - 21 - sway, 1.4],
      ]
      paint(tube(list, [0, 1]), c, {
        hair: 1.1,
        inside: () => {
          ctx.fillStyle = f.belly
          trace(world(oval(list[4][0] + 1, list[4][1] + 4, 9, 10.5)))
          ctx.fill()
        },
      })
    }

    /** The body as a shape around the back bone. Each row: place on it, width behind, width in front. */
    function torso() {
      const rows = {
        bare: [
          [-0.13, 0.62, 0.66],
          [0.02, 0.96, 1.02],
          [0.3, 0.98, 1.16],
          [0.62, 0.86, 0.98],
          [0.86, 0.74, 0.74],
          [1.0, 0.44, 0.44],
        ],
        sweater: [
          [-0.1, 0.92, 0.98],
          [0.02, 1.05, 1.1],
          [0.32, 1.04, 1.16],
          [0.64, 0.98, 1.02],
          [0.87, 0.84, 0.82],
          [1.01, 0.46, 0.46],
        ],
        shirt: [
          [-0.08, 0.9, 0.96],
          [0.04, 0.94, 1.02],
          [0.32, 0.93, 1.06],
          [0.64, 0.92, 0.95],
          [0.87, 0.82, 0.8],
          [1.01, 0.42, 0.42],
        ],
        coat: [
          [-0.86, 1.5, 1.5],
          [-0.42, 1.34, 1.36],
          [0.02, 1.14, 1.2],
          [0.34, 1.02, 1.12],
          [0.66, 0.94, 0.98],
          [0.88, 0.8, 0.78],
          [1.02, 0.46, 0.46],
        ],
        dress: [
          [-0.7, 1.62, 1.62],
          [-0.3, 1.3, 1.32],
          [0.06, 1.0, 1.04],
          [0.34, 0.86, 0.94],
          [0.66, 0.86, 0.9],
          [0.88, 0.76, 0.74],
          [1.01, 0.4, 0.4],
        ],
        beast: [
          [-0.2, 0.7, 0.74],
          [-0.04, 0.98, 1.0],
          [0.22, 1.05, 1.13],
          [0.55, 0.98, 1.05],
          [0.86, 0.84, 0.86],
          [1.06, 0.68, 0.68],
        ],
      }
      const list = rows[f.beast ? 'beast' : (f.top ?? 'bare')] ?? rows.sweater
      const breath = 1 + s.breath * 0.012
      const spot = (k) => {
        if (k < 0) {
          // Cloth below the hip follows the legs and stays behind when the body moves.
          const deep = -k * f.legs * (f.coatLong ?? 1)
          return [hip[0] - s.drag * deep * 0.9, hip[1] + deep, 0]
        }
        const low = k < 0.5
        const [a, b, x] = low ? [hip, waist, k * 2] : [waist, neck, k * 2 - 1]
        return [mix(a[0], b[0], x), mix(a[1], b[1], x), low ? lean : lean + bend]
      }
      const back = [],
        front = []
      for (const [k, w1, w2] of list) {
        const [x, y, turn] = spot(k),
          b = k > 0.1 && k < 0.8 ? breath * (f.round ?? 1) : 1
        back.push([x - Math.cos(turn) * w1 * wide * b, y - Math.sin(turn) * w1 * wide * b])
        front.unshift([x + Math.cos(turn) * w2 * wide * b, y + Math.sin(turn) * w2 * wide * b])
      }
      const fill = f.top ? f.topColor : f.skin
      const outline = [...back, ...front]
      paint(outline, fill, {
        hair: f.top ? 0 : fur ? 1.6 : 0,
        inside: () => {
          if (f.belly && !f.top) {
            const [x, y] = spot(0.36)
            ctx.fillStyle = f.belly
            trace(
              wobble(
                curve(world(oval(x + wide * 0.3 * side, y, wide * 0.72, f.torso * 0.44, lean, 10))),
                true,
              ),
            )
            ctx.fill()
          }
          if (f.pattern) pattern(spot, wide)
          // The side away from the light, and the shadow of the head.
          ctx.globalCompositeOperation = 'multiply'
          ctx.fillStyle = 'rgba(70,40,110,.16)'
          trace(curve(world(outline.map(([x, y]) => [x + wide * 0.62 * d * s.light, y - 3]))))
          ctx.rect(s.x - 4000, s.y - 4000, 8000, 8000)
          ctx.fill('evenodd')
          ctx.globalCompositeOperation = 'source-over'
        },
      })
      if (f.top === 'coat' || f.top === 'shirt') {
        // The edge where it closes, with buttons.
        const seam = [0.94, 0.6, 0.3, 0, ...(f.top === 'coat' ? [-0.4, -0.8] : [])].map((k) => {
          const [x, y] = spot(k)
          return [x + wide * (0.24 + (k < 0 ? -k * 0.12 : 0)) * side, y]
        })
        stroke(curve(world(seam), false), ink(fill), 0.9)
        for (const k of f.top === 'coat' ? [0.72, 0.36, 0, -0.36] : [0.7, 0.42, 0.14]) {
          const [x, y] = spot(k)
          paint(
            oval(x + wide * (0.24 * side + 0.17), y, 1.15, 1.15, 0, 7),
            f.buttons ?? pale(fill, 0.6),
            { edge: 0.6 },
          )
        }
      }
      if (f.top === 'coat') {
        const [x, y] = spot(-0.22)
        stroke(
          curve(
            world([
              [x - wide * 0.86, y - 1],
              [x - wide * 0.62, y + 0.6],
              [x - wide * 0.34, y],
            ]),
            false,
          ),
          ink(fill),
          1.1,
        )
      }
      if (f.top === 'sweater') {
        const [x, y] = spot(-0.02)
        stroke(
          curve(
            world([
              [x - wide * 1.0, y - 1.2],
              [x, y + 0.6],
              [x + wide * 1.08, y - 1.2],
            ]),
            false,
          ),
          ink(fill),
          0.8,
        )
      }
    }
    function pattern(spot, wide) {
      const color = f.patternColor ?? pale(f.topColor, 0.6)
      if (f.pattern === 'stripes')
        for (let k = -0.95; k < 0.95; k += 0.19) {
          const [x, y] = spot(k)
          stroke(
            curve(
              world([
                [x - wide * 1.8, y - 1.6],
                [x - wide * 0.5, y + 0.5],
                [x + wide * 0.5, y + 0.6],
                [x + wide * 1.8, y - 1.6],
              ]),
              false,
            ),
            color,
            (2.4 * u) / line,
            false,
            false,
          )
        }
      else
        for (let i = 0; i < 26; i++) {
          const [x, y] = spot(-0.85 + (i / 26) * 1.75)
          paint(oval(x + (((i * 0.382) % 1) * 2 - 1) * wide * 1.3, y, 1.35, 1.35, 0, 7), color, {
            edge: 0,
          })
        }
    }

    // ------------------------------------------------ the head

    const rx = R * (f.headWide ?? (f.beast ? 1.22 : 1.02)) * (1 / Math.sqrt(1 + s.stretch * 0.5)),
      ry = R * (f.headTall ?? (f.beast ? 0.98 : 1)) * (1 + s.stretch * 0.5)
    const look = s.look * 33,
      pitch = -(e.nod + s.nod) * 0.8
    const put = ([x, y]) => [
      head[0] + x * Math.cos(headTurn) - y * Math.sin(headTurn),
      head[1] + x * Math.sin(headTurn) + y * Math.cos(headTurn),
    ]
    /** A place on the head like a place on a globe, so that the face turns with it. */
    const globe = (long, lat, out = 1) => {
      const l = rad(long + look),
        a = rad(clamp(lat + pitch, -88, 88))
      return [rx * Math.sin(l) * Math.cos(a) * out, -ry * Math.sin(a) * out]
    }
    const facing = (long) => Math.max(0.1, Math.cos(rad(long + look)))
    const jaw = f.jaw ?? 0.08
    const skull = (out = 1) =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * TAU,
          low = Math.max(0, Math.sin(a))
        return put([
          Math.cos(a) * rx * out * (1 - jaw * low * 1.6) + low * side * rx * 0.05,
          Math.sin(a) * ry * out * (1 + jaw * low * 0.3),
        ])
      })
    const hairFill = f.hairColor,
      hairs = hairStyles[f.hair]
    if (f.hair && !hairs)
      throw Error(`There is no hair "${f.hair}". There are: ${Object.keys(hairStyles).join(', ')}.`)
    const swing = s.drag * -9

    function hairBehind() {
      if (hairs?.long) {
        const l = hairs.long * R
        paint(
          [
            [-rx * 1.08, -ry * 0.5],
            [-rx * 1.24 + swing * 0.3, ry * 0.15],
            [-rx * 1.2 + swing * 0.8, l * 0.74],
            [-rx * 0.92 + swing, l * 1.0],
            [-rx * 0.2 + swing, l * 1.07],
            [rx * 0.5 + swing * 0.8, l * 0.96],
            [rx * 0.92 + swing * 0.4, ry * 0.4],
            [rx * 0.9, -ry * 0.5],
            [0, -ry * 1.05],
          ].map(put),
          dark(hairFill, 0.2),
        )
      }
      if (hairs?.bun) paint(oval(...put([-rx * 0.62, -ry * 1.12]), R * 0.42, R * 0.38), hairFill)
      if (hairs?.tail)
        paint(
          tube(
            [
              [...put([-rx * 0.9, -ry * 0.35]), R * 0.2],
              [...put([-rx * 1.5 + swing, 0]), R * 0.32],
              [...put([-rx * 1.62 + swing * 2, ry * 0.75]), R * 0.24],
              [...put([-rx * 1.4 + swing * 2.6, ry * 1.25]), R * 0.06],
            ],
            [0.5, 1],
          ),
          hairFill,
        )
    }
    function ears(near) {
      const c = f.skin,
        inner = blend(f.skin, '#e88f8f', 0.55)
      const flick =
        Math.max(0, Math.sin(s.t * 0.9 + f.seed) - 0.985) * 500 +
        s.drag * 26 -
        e.browIn * 6 * (e.smile < 0 ? 1.6 : 0)
      for (const k of near ? [-1] : [1]) {
        const turned = Math.abs(look) > 14 ? 1 : 0.6
        if (f.beak || f.ears === 'none') continue
        if (!f.ears) {
          if (hairs?.cover || f.hat === 'hood') continue
          if (k > 0 && look > 12) continue
          if (near) {
            const [x, y] = globe(k * 84, -6)
            paint(oval(...put([x * 1.02, y]), R * 0.2, R * 0.25, 0, 8), dark(c, 0.06))
          }
          continue
        }
        const spot = globe(
            k * (f.ears === 'flop' ? 64 : 42),
            f.ears === 'flop' ? 46 : f.ears === 'big' ? 40 : 54,
            0.98,
          ),
          turn = rad(k * (f.ears === 'big' ? 34 : 20) - (look / 33) * 8 + flick * k)
        const e2 = ([x, y]) =>
          put([
            spot[0] + x * Math.cos(turn) - y * Math.sin(turn),
            spot[1] + x * Math.sin(turn) + y * Math.cos(turn),
          ])
        const w = R * (k > 0 ? 0.86 : 1) * turned
        const forms = {
          point: [
            [
              [-0.4, 0.3],
              [-0.36, -0.2],
              [-0.02, -0.86],
              [0.36, -0.2],
              [0.42, 0.3],
            ],
            [
              [-0.18, 0.1],
              [-0.15, -0.2],
              [-0.01, -0.56],
              [0.17, -0.2],
              [0.2, 0.1],
            ],
          ],
          round: [oval(0, -0.12, 0.38, 0.38, 0, 9), oval(0.02, -0.1, 0.21, 0.22, 0, 8)],
          big: [oval(0, -0.36, 0.62, 0.6, 0, 10), oval(0.02, -0.33, 0.41, 0.4, 0, 9)],
          tall: [
            [
              [-0.2, 0.3],
              [-0.31, -0.6],
              [-0.24, -1.4],
              [0, -1.72],
              [0.24, -1.4],
              [0.3, -0.6],
              [0.22, 0.3],
            ],
            [
              [-0.1, 0],
              [-0.15, -0.6],
              [-0.1, -1.2],
              [0, -1.42],
              [0.11, -1.2],
              [0.15, -0.6],
              [0.1, 0],
            ],
          ],
          flop: [
            [
              [-0.18, 0.05],
              [-0.42 * k - 0.1, -0.1],
              [k * 0.72, 0.25],
              [k * 0.8, 0.95],
              [k * 0.5, 1.22],
              [k * 0.24, 0.8],
              [0.12, 0.15],
            ],
            null,
          ],
        }[f.ears]
        if (!forms) throw Error(`There are no ears "${f.ears}".`)
        paint(
          forms[0].map(([x, y]) => e2([x * w, y * R])),
          f.ears === 'flop' ? dark(c, 0.28) : c,
          { hair: f.beast ? 0.8 : 0 },
        )
        if (forms[1])
          paint(
            forms[1].map(([x, y]) => e2([x * w, y * R])),
            inner,
            { edge: 0 },
          )
      }
    }
    function horns() {
      if (!f.horns) return
      for (const k of [1, -1]) {
        const [x, y] = globe(k * 26, 62, 0.96),
          c = f.horns === 'leaf' ? '#8fb35a' : '#e8d3a8'
        if (f.horns === 'leaf') {
          if (k < 0) continue
          const w = swing * 0.5
          stroke(
            curve(
              world(
                [
                  [x * 0, -ry],
                  [1 + w * 0.3, -ry - R * 0.35],
                  [2 + w, -ry - R * 0.55],
                ].map(put),
              ),
              false,
            ),
            ink(c),
            1.7,
            false,
            false,
          )
          paint(
            [
              [2 + w, -ry - R * 0.5],
              [R * 0.4 + w, -ry - R * 0.98],
              [R * 0.95 + w * 1.4, -ry - R * 0.82],
              [R * 0.72 + w, -ry - R * 0.44],
            ].map(put),
            c,
          )
          paint(
            [
              [1 + w, -ry - R * 0.45],
              [-R * 0.3 + w, -ry - R * 0.72],
              [-R * 0.62 + w, -ry - R * 0.5],
              [-R * 0.34 + w, -ry - R * 0.3],
            ].map(put),
            dark(c, 0.14),
          )
        } else
          paint(
            tube(
              [
                [...put([x, y + 1]), R * 0.15],
                [...put([x + k * R * 0.22, y - R * 0.32]), R * 0.12],
                [...put([x + k * R * 0.14, y - R * 0.66]), R * 0.04],
              ],
              [0, 1],
            ),
            c,
          )
      }
    }

    function eye(k) {
      const apart = f.eyesApart ?? (f.beast ? 21 : f.muzzle ? 27 : 24)
      const long = k * apart,
        lat = f.eyesHigh ?? (f.muzzle ? 9 : f.beast ? 14 : -5)
      const [x, y] = globe(long, lat),
        squeeze = facing(long)
      if (squeeze < 0.16) return
      const size = (f.eye ?? 1) * e.eye * R
      const shut = Math.max(e.lid, s.blink),
        c = '#241a2c'
      const white = f.eyes === 'round'
      const w = size * (white ? 0.23 : 0.105) * (0.45 + squeeze * 0.6),
        h = size * (white ? 0.25 : 0.15)
      const gx = s.gaze[0] * w * (white ? 0.5 : 0.55),
        gy = s.gaze[1] * h * (white ? 0.42 : 0.35)
      const cx = white ? x : x + gx,
        cy = white ? y : y + gy
      if (shut > 0.86) {
        // Closed: a smile pushes the line up, sleep lets it hang.
        const up = e.low > 0.5 && s.blink < 0.5 ? -1 : 0.55
        stroke(
          curve(
            world(
              [
                [cx - w * 1.25, cy - up * h * 0.1],
                [cx, cy + up * h * 0.75],
                [cx + w * 1.25, cy - up * h * 0.1],
              ].map(put),
            ),
            false,
          ),
          c,
          1.7,
          false,
          false,
        )
      } else {
        if (white) paint(oval(...put([x, y]), w, h, headTurn, 12), '#fff8ea', { edge: 0.8 })
        const q = white ? 0.52 : 1
        paint(
          oval(
            ...put([white ? x + gx : cx, white ? y + gy : cy]),
            w * q,
            h * (white ? 0.58 : 1),
            headTurn,
            10,
          ),
          c,
          { edge: 0 },
        )
        const shine = put([
          (white ? x + gx : cx) + w * 0.26 * s.light * d - w * 0.08,
          (white ? y + gy : cy) - h * 0.3,
        ])
        paint(oval(...shine, w * (white ? 0.17 : 0.3), h * (white ? 0.17 : 0.24), 0, 7), '#fffdf4', {
          edge: 0,
        })
        // Lids are skin that slides over the eye. Their slope carries the mood.
        const slope = clamp((e.browOut - e.browIn) * 0.24, -0.34, 0.34) * k,
          lid = (level, from) => {
            const ly = y + (from < 0 ? -h * 1.35 : h * 1.35) + (from < 0 ? 1 : -1) * level * h * 2.5
            return [
              [x - w * 1.5, ly - slope * w * -1.5],
              [x + w * 1.5, ly - slope * w * 1.5],
            ]
          }
        const cover = (level, from) => {
          if (level < 0.09) return
          const [a, b] = lid(level, from)
          paint(
            [[x - w * 1.5, y + from * h * 1.5], [x + w * 1.5, y + from * h * 1.5], b, a].map(put),
            white ? dark(f.skin, 0.1) : f.hat === 'hood' ? f.skin : f.skin,
            { edge: 0 },
          )
          stroke(
            curve(
              world([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + from * h * -0.12], b].map(put)),
              false,
            ),
            white ? ink(f.skin) : c,
            from < 0 ? 1.15 : 0.7,
            false,
            false,
          )
        }
        cover(shut, -1)
        cover(e.low * 0.55, 1)
      }
      // The brow.
      const high = (white ? 0.36 : 0.32) * R,
        inX = globe(k * (apart - (white ? 12 : 13)), lat)[0],
        outX = globe(k * (apart + (white ? 15 : 17)), lat)[0]
      const by = (v) => y - high - (v + (k < 0 ? 1 : -0.25) * e.skew) * R * 0.13
      const thick = (f.browWide ?? 0.8) * R * 0.05
      ctx.save()
      trace(curve(world(skull(1.01))))
      ctx.clip()
      paint(
        tube(
          [
            [...put([inX, by(e.browIn)]), thick],
            [...put([(inX + outX) / 2, by((e.browIn + e.browOut) / 2 + 0.22)]), thick * 1.15],
            [...put([outX, by(e.browOut)]), thick * 0.55],
          ],
          [1, 1],
        ),
        f.brow,
        { edge: 0 },
      )
      ctx.restore()
      if (e.tear > 0.3) {
        const fall = (s.t * 0.7 + (k > 0 ? 0.5 : 0)) % 1
        paint(
          oval(
            ...put([x + k * w * 0.4, y + h + fall * R * 0.6]),
            R * 0.05,
            R * 0.075 * (1 + fall * 0.4),
            0,
            8,
          ),
          '#bfe6f5',
          { edge: 0.6 },
        )
      }
    }

    function mouth() {
      const code = {
        x: [0, 1, 0],
        m: [0.14, 0.95, 0],
        a: [0.8, 1.02, 0.1],
        e: [0.42, 1.28, 0],
        o: [0.55, 0.62, 1],
        s: [0.2, 1.14, 0],
      }[s.mouth] ?? [0, 1, 0]
      const talks = s.mouth !== undefined
      const open = talks ? Math.max(code[0], e.open * 0.35) : e.open
      const beak = f.beak,
        base = f.muzzle ? f.muzzle : 0
      const [x0, y0] = globe(0, f.mouthLow ?? (f.muzzle ? -27 : f.beast ? -20 : -37))
      const ahead = base * R * 0.42 * (look / 33)
      const x = x0 + ahead,
        y = y0
      const w =
          R *
          (f.mouth ?? (f.beast ? 0.36 : f.muzzle ? 0.24 : 0.27)) *
          code[1] *
          (0.5 + facing(0) * 0.5) *
          (1 + Math.max(0, e.smile) * 0.22),
        curl = e.smile * R * 0.13 * (talks ? 0.7 : 1)
      const deep = open * R * (f.beast ? 0.42 : 0.34)
      if (beak) {
        // The two halves of a beak.
        const tip = R * 0.52 * (look / 33),
          b = R * 0.33
        paint(
          [
            [x0 - b, y0 - R * 0.05],
            [x0 + tip * 0.6 + b * 0.4, y0 + deep * 0.75],
            [x0 + b * 0.8, y0 - R * 0.02],
          ].map(put),
          dark(beak, 0.24),
        )
        paint(
          [
            [x0 - b * 0.9, y0 - R * 0.02],
            [x0 - b * 0.55, y0 - R * 0.27],
            [x0 + b * 0.3, y0 - R * 0.33],
            [x0 + tip * 0.62 + b * 0.5, y0 - R * 0.16],
            [x0 + tip + b * 0.72, y0 + R * 0.1 - curl * 0.2],
            [x0 + tip * 0.5 + b * 0.3, y0 + R * 0.05],
          ].map(put),
          beak,
        )
        return
      }
      if (open < 0.07) {
        stroke(
          curve(
            world(
              [
                [x - w, y - curl],
                [x - w * 0.5, y + curl * 0.35],
                [x, y + curl * 0.62],
                [x + w * 0.5, y + curl * 0.35],
                [x + w, y - curl],
              ].map(put),
            ),
            false,
          ),
          blend(ink(f.muzzle ? '#8a4a3a' : f.skin), '#5c1626', 0.4),
          1.5,
          false,
          false,
        )
        return
      }
      const lip = [
        [x - w, y - curl * 0.9],
        [x - w * 0.5, y - deep * 0.16 + curl * 0.1],
        [x, y - deep * 0.2 + curl * 0.3],
        [x + w * 0.5, y - deep * 0.16 + curl * 0.1],
        [x + w, y - curl * 0.9],
        [x + w * 0.62, y + deep * 0.62],
        [x, y + deep * 0.92 + curl * 0.2],
        [x - w * 0.62, y + deep * 0.62],
      ]
      paint(lip.map(put), '#531528', {
        edge: 0.9,
        inside: () => {
          paint(oval(...put([x, y + deep * 1.0]), w * 0.72, deep * 0.52, headTurn, 9), '#e0707a', {
            edge: 0,
          })
          if (s.mouth === 'e' || s.mouth === 's' || (!talks && e.smile > 0.6))
            paint(
              [
                [x - w, y - deep * 0.5 - curl],
                [x + w, y - deep * 0.5 - curl],
                [x + w * 0.9, y + deep * 0.1 - curl * 0.2],
                [x, y + deep * 0.12 + curl * 0.3],
                [x - w * 0.9, y + deep * 0.1 - curl * 0.2],
              ].map(put),
              '#fffaf0',
              { edge: 0 },
            )
        },
      })
    }

    function face() {
      const flush = (k) => {
        const [x, y] = globe(k * 42, f.muzzle ? -12 : -24)
        if (facing(k * 42) < 0.25 || !f.cheeks) return
        ctx.save()
        trace(curve(world(skull())))
        ctx.clip()
        ctx.globalAlpha = e.red * 0.5
        paint(
          oval(...put([x, y]), R * 0.19 * (0.4 + facing(k * 42) * 0.6), R * 0.13, headTurn, 9),
          '#e8503f',
          { edge: 0 },
        )
        ctx.restore()
      }
      flush(1)
      flush(-1)
      if (f.muzzle) {
        const [x, y] = globe(0, -22),
          ahead = f.muzzle * R * 0.42 * (look / 33)
        paint(
          oval(
            ...put([x + ahead * 0.9, y]),
            R * (0.32 + f.muzzle * 0.2),
            R * (0.26 + f.muzzle * 0.12),
            headTurn,
            11,
          ),
          f.belly ?? pale(f.skin, 0.5),
          { edge: 0.7 },
        )
      }
      mouth()
      if (f.muzzle) {
        const [x, y] = globe(0, -10),
          ahead = f.muzzle * R * 0.62 * (look / 33)
        paint(
          [
            [-0.13, -0.05],
            [0, -0.09],
            [0.13, -0.05],
            [0.08, 0.06],
            [0, 0.1],
            [-0.08, 0.06],
          ].map(([a, b]) =>
            put([x + ahead + a * R * (0.8 + f.muzzle * 0.7), y + b * R * (0.8 + f.muzzle * 0.7)]),
          ),
          '#2c1b26',
          { edge: 0 },
        )
      } else if (f.nose === 'long') {
        const [x, y] = globe(0, -14)
        paint(
          tube(
            [
              [...put([x - R * 0.02, y - R * 0.1]), R * 0.07],
              [...put([x + R * 0.2 * (look / 33), y + R * 0.04]), R * 0.11],
              [...put([x + R * 0.34 * (look / 33), y + R * 0.1]), R * 0.12],
            ],
            [0.6, 1],
          ),
          blend(f.skin, '#e2654f', 0.28),
          { edge: 0.8 },
        )
      } else if (f.nose === 'button') {
        const [x, y] = globe(2, -17)
        paint(
          oval(...put([x + R * 0.1 * (look / 33), y]), R * 0.085, R * 0.068, 0, 8),
          blend(f.skin, '#e2654f', 0.42),
          { edge: 0 },
        )
      } else if (f.beast) {
        const [x, y] = globe(0, 2)
        paint(
          oval(...put([x + R * 0.12 * (look / 33), y]), R * 0.2, R * 0.14, 0, 9),
          dark(f.skin, 0.6),
          { edge: 0.7 },
        )
      }
      eye(1)
      eye(-1)
      if (f.beard) {
        const list = []
        for (let l = -84; l <= 84; l += 12)
          if (Math.abs(l + look) < 92) list.push(globe(l, Math.abs(l) > 40 ? -12 : -27, 1.01))
        const low = []
        for (let a = 150; a >= 30; a -= 15)
          low.push([
            Math.cos(rad(a)) * rx * 1.04,
            Math.sin(rad(a)) * ry * (1.12 + (f.beard === 'long' ? 0.5 * Math.sin(rad(a)) : 0.05)),
          ])
        paint([...list, ...low.reverse()].map(put), f.hairColor, { hair: 0.7 })
        mouth()
      }
      if (f.glasses) {
        const apart = f.eyesApart ?? 24
        for (const k of [1, -1]) {
          const [x, y] = globe(k * apart, f.eyesHigh ?? (f.muzzle ? 9 : -5))
          stroke(
            curve(
              world(oval(...put([x, y]), R * 0.25 * (0.4 + facing(k * apart) * 0.6), R * 0.25, 0, 12)),
              true,
            ),
            f.glasses,
            1.6,
            true,
            false,
          )
        }
        const [a, b] = [globe(-8, -4), globe(8, -4)]
        stroke(
          curve(world([a, [(a[0] + b[0]) / 2, a[1] - R * 0.03], b].map(put)), false),
          f.glasses,
          1.5,
          false,
          false,
        )
      }
    }
    /** Hair on the head: from the top down to a line that depends on the side. */
    function hairFront() {
      if (!hairs?.edge) return
      const low = []
      for (let l = 90 - look; l >= -90 - look; l -= 7.5) {
        const a = Math.abs(l)
        low.push(globe(l, hairs.edge(a, l, f), 1.02))
      }
      const [first, last] = [low[0], low.at(-1)]
      const angle = ([x, y]) => Math.atan2(y / ry, x / rx)
      let from = angle(last),
        to = angle(first)
      if (from > 0) from -= TAU
      const top = []
      for (let i = 1; i < 16; i++) {
        const a = mix(from, to, i / 16),
          big =
            1.0 +
            hairs.big *
              Math.sin((i / 16) * Math.PI) ** 0.6 *
              (hairs.lumps ? 1 + Math.abs(Math.sin(i * 1.9)) * hairs.lumps : 1)
        top.push([Math.cos(a) * rx * big, Math.sin(a) * ry * big])
      }
      paint([...low, ...top].map(put), hairFill, {
        hair: hairs.wild ?? 0,
        inside: () => {
          for (let i = 0; i < 6; i++) {
            const l = -70 + i * 26 - look * 0.4
            stroke(
              curve(
                world([globe(l * 0.3, 80, 1.05), globe(l * 0.8, 58, 1.04), globe(l, 30, 1.02)].map(put)),
                false,
              ),
              i % 2 ? dark(hairFill, 0.4) : pale(hairFill, 0.22),
              1.3,
            )
          }
        },
      })
    }
    function hat() {
      const c = f.hatColor ?? f.topColor
      if (f.hat === 'beanie') {
        const list = []
        for (let a = 188; a <= 352; a += 12)
          list.push([Math.cos(rad(a)) * rx * 1.1, Math.sin(rad(a)) * ry * 1.16])
        const rim = []
        for (let l = 90 - look; l >= -90 - look; l -= 15) rim.push(globe(l, 24, 1.08))
        paint([...list, ...rim].map(put), c)
        paint(
          [
            ...rim.map(([x, y]) => [x * 1.03, y - R * 0.12]),
            ...rim.map(([x, y]) => [x * 1.03, y + R * 0.13]).reverse(),
          ].map(put),
          dark(c, 0.18),
        )
        paint(oval(...put([swing * 0.3, -ry * 1.24]), R * 0.2, R * 0.19), pale(c, 0.5), { hair: 1 })
      }
      if (f.hat === 'cap' || f.hat === 'straw') {
        const c2 = f.hat === 'straw' ? (f.hatColor ?? '#e2bd6b') : c
        const wideRim = f.hat === 'straw' ? 1.75 : 1.02
        if (f.hat === 'straw')
          paint(oval(...put([look * 0.05, -ry * 0.5]), rx * wideRim, R * 0.3, headTurn, 14), c2)
        const list = []
        for (let a = 184; a <= 356; a += 14)
          list.push([Math.cos(rad(a)) * rx * 1.04, Math.sin(rad(a)) * ry * 1.14 - R * 0.1])
        paint([...list, [rx * 0.9, -ry * 0.42], [0, -ry * 0.32], [-rx * 0.9, -ry * 0.42]].map(put), c2)
        if (f.hat === 'cap')
          paint(
            [
              [look * 0.1, -ry * 0.46],
              [rx * (0.3 + look / 40), -ry * 0.62],
              [rx * (0.7 + look / 33), -ry * 0.42],
              [rx * (0.6 + look / 40), -ry * 0.28],
              [look * 0.1, -ry * 0.3],
            ].map(put),
            dark(c2, 0.2),
          )
        else
          stroke(
            curve(
              world(
                [
                  [-rx * 0.98, -ry * 0.52],
                  [0, -ry * 0.4],
                  [rx * 0.98, -ry * 0.52],
                ].map(put),
              ),
              false,
            ),
            f.topColor,
            (2.6 * u) / line,
            false,
            false,
          )
      }
    }
    function scarf() {
      if (!f.scarf) return
      const w = wide * 0.74,
        tip = s.drag * -26 + Math.sin(s.t * 2.1 + f.seed) * 1.4
      const o = [neck[0] - wide * 0.34, neck[1] + 2.4]
      paint(
        tube(
          [
            [...o, 2.6],
            [o[0] - 4 + tip * 0.4, o[1] + 8, 2.9],
            [o[0] - 5 + tip, o[1] + 17, 3],
          ],
          [0.5, 0.1],
        ),
        dark(f.scarf, 0.14),
      )
      paint(
        tube(
          [
            [neck[0] - w, neck[1] + 1.4, 2.6],
            [neck[0] - w * 0.2, neck[1] + 3.6, 3.4],
            [neck[0] + w * 0.6, neck[1] + 3.2, 3.4],
            [neck[0] + w * 1.05, neck[1] + 0.8, 2.6],
          ],
          [0.8, 0.8],
        ),
        f.scarf,
      )
    }
    function wholeHead() {
      if (f.hat === 'hood') {
        const c = f.topColor
        paint(
          [
            [-1.12, 0.2],
            [-1.2, -0.4],
            [-0.86, -1.02],
            [-0.1, -1.3],
            [0.62, -1.08],
            [1.06, -0.4],
            [1.06, 0.36],
            [0.7, 0.96],
            [0, 1.14],
            [-0.78, 0.92],
          ].map(([x, y]) => put([x * rx, y * ry])),
          c,
          {
            inside: () => {
              ctx.fillStyle = 'rgba(50,25,80,.2)'
              trace(
                curve(
                  world(oval(...put([-rx * 0.75 * s.light * d, ry * 0.1]), rx * 0.72, ry * 1.2, 0, 10)),
                ),
              )
              ctx.fill()
            },
          },
        )
        const hole = Array.from({ length: 16 }, (_, i) =>
          put(globe(Math.cos((i / 16) * TAU) * 58, Math.sin((i / 16) * TAU) * 50 - 8)),
        )
        paint(hole, f.skin, {
          edge: 1.2,
          inside: () => {
            if (f.hair)
              paint(
                [
                  [-1, -1.2],
                  [1, -1.2],
                  [0.9, -0.28],
                  [0.42, -0.42],
                  [0.1, -0.26],
                  [-0.3, -0.4],
                  [-0.66, -0.2],
                  [-1, -0.1],
                ].map(([x, y]) => put([x * rx + (look / 33) * R * 0.3, y * ry])),
                hairFill,
              )
          },
        })
        face()
        return
      }
      hairBehind()
      ears(false)
      if (f.ears && f.ears !== 'flop') ears(true)
      horns()
      const fill = f.skin
      paint(skull(), fill, {
        hair: f.beast ? 1.5 : f.fluffy ? 0.9 : 0,
        inside: () => {
          if (f.mask) {
            // A pale face, as foxes and cats have it.
            ctx.fillStyle = f.belly
            for (const k of [1, -1]) {
              trace(
                wobble(
                  curve(
                    world(
                      [
                        globe(k * 8, 6),
                        globe(k * 30, -4),
                        globe(k * 64, -6),
                        globe(k * 70, -50),
                        globe(0, -80),
                        globe(0, -10),
                      ].map(put),
                    ),
                  ),
                  true,
                ),
              )
              ctx.fill()
            }
          }
          ctx.fillStyle = 'rgba(80,35,90,.13)'
          trace(curve(world(skull().map(([x, y]) => [x + R * 0.5 * d * s.light, y - R * 0.16]))))
          ctx.rect(s.x - 4000, s.y - 4000, 8000, 8000)
          ctx.fill('evenodd')
        },
      })
      if (f.beast) {
        // Head and body are one piece: the line between them goes away.
        ctx.fillStyle = f.skin
        trace(
          curve(
            world(
              [
                [-0.9, 0.42],
                [-0.86, 1.1],
                [0, 1.4],
                [0.86, 1.1],
                [0.9, 0.42],
                [0, 0.1],
              ].map(([x, y]) => put([x * rx, y * ry])),
            ),
          ),
        )
        ctx.fill()
      }
      face()
      hairFront()
      if (!f.ears || f.ears === 'flop') ears(true)
      hat()
    }

    tail()
    arm(1)
    leg(1)
    leg(-1)
    if (f.beast) {
      torso()
      wholeHead()
      scarf()
      arm(-1)
    } else {
      // The neck.
      if (!f.muzzle && f.hat !== 'hood')
        paint(
          tube(
            [
              [neck[0], neck[1] + 2, f.head * 0.12],
              [mix(neck[0], head[0], 0.5), mix(neck[1], head[1], 0.5), f.head * 0.115],
            ],
            [0.3, 0],
          ),
          dark(f.skin, 0.14),
        )
      torso()
      wholeHead()
      scarf()
      arm(-1)
    }
    return { head: at(...head), R: R * u * (f.beast ? 1.2 : 1), hands }
  }

  /** big: how thick the hair is; edge: how low it goes, for each side of the head (0 is the front). */
  const hairStyles = {
    short: {
      big: 0.13,
      edge: (a) => (a < 46 ? 36 - ((a * 0.9) % 14) * 0.5 : a < 66 ? 14 : a < 96 ? 4 : -34),
    },
    fringe: { big: 0.14, edge: (a) => (a < 56 ? 17 + ((a * 1.3) % 15) * 0.6 : a < 100 ? -6 : -44) },
    bob: {
      big: 0.17,
      long: 0.92,
      cover: true,
      edge: (a) => (a < 50 ? 19 + ((a * 1.1) % 13) * 0.5 : a < 62 ? 0 : -46),
    },
    long: {
      big: 0.15,
      long: 2.1,
      cover: true,
      edge: (a) => (a < 40 ? 34 - a * 0.1 : a < 60 ? 10 : -50),
    },
    bun: { big: 0.1, bun: true, edge: (a) => (a < 50 ? 38 : a < 74 ? 20 : a < 98 ? 2 : -34) },
    ponytail: {
      big: 0.11,
      tail: true,
      edge: (a) => (a < 50 ? 30 + ((a * 1.2) % 12) * 0.4 : a < 74 ? 16 : a < 98 ? 0 : -30),
    },
    curly: {
      big: 0.3,
      lumps: 0.55,
      wild: 1.6,
      cover: true,
      edge: (a) => (a < 50 ? 26 : a < 70 ? 6 : -38),
    },
    spiky: { big: 0.26, wild: 3.4, edge: (a) => (a < 52 ? 30 - (a % 17) * 0.9 : a < 80 ? 6 : -30) },
    bald: { big: 0.02, edge: (a) => (a < 74 ? 86 : a < 100 ? 14 : -26) },
  }

  // ---------------------------------------------------------------- light on a figure

  let layer, mask
  const canvasLike = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
  /** Paints one figure on its own sheet, gives it texture and light, and lays it on the picture. */
  function place(target, f, s, view, mood) {
    const { width, height } = target.canvas
    if (!layer || layer.width !== width || layer.height !== height) {
      layer = canvasLike(width, height)
      mask = canvasLike(width, height)
    }
    const g = layer.getContext('2d'),
      m = mask.getContext('2d')
    // Only the part of the sheet that the figure can reach is touched.
    const k = view.zoom,
      reach = f.height * 0.95 * k
    const cx = (s.x - view.x) * k + width / 2,
      cy = (s.y - f.height * 0.5 - view.y) * k + height / 2
    const box = [Math.max(0, Math.floor(cx - reach)), Math.max(0, Math.floor(cy - reach)), 0, 0]
    box[2] = Math.min(width, Math.ceil(cx + reach)) - box[0]
    box[3] = Math.min(height, Math.ceil(cy + reach)) - box[1]
    if (box[2] <= 0 || box[3] <= 0) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalCompositeOperation = 'source-over'
    g.clearRect(...box)
    g.save()
    g.setTransform(k, 0, 0, k, width / 2 - view.x * k, height / 2 - view.y * k)
    ctx = g
    // Close to somebody the lines need more points to stay round.
    detail = clamp(4.6 / k, 1.4, 5)
    const where = drawFigure(f, s)
    detail = 5
    g.restore()
    g.save()
    g.beginPath()
    g.rect(...box)
    g.clip()
    g.globalCompositeOperation = 'source-atop'
    // The brush moves with the figure, not with the paper.
    g.save()
    g.translate(cx, cy)
    g.scale(k * 0.8, k * 0.8)
    g.globalAlpha = 0.72
    g.fillStyle = g.createPattern(streaks, 'repeat')
    g.fillRect(-reach / k / 0.8, -reach / k / 0.8, (2 * reach) / k / 0.8, (2 * reach) / k / 0.8)
    g.restore()
    if (mood.wash) {
      g.fillStyle = mood.wash
      g.fillRect(...box)
    }
    // One light for everything: warm on its side, cool on the other.
    const half = f.height * 0.36 * k,
      side = mood.side
    const fall = g.createLinearGradient(cx + side * half, cy - half, cx - side * half, cy + half)
    fall.addColorStop(0, mood.light)
    fall.addColorStop(0.5, 'rgba(0,0,0,0)')
    fall.addColorStop(1, mood.shade)
    g.fillStyle = fall
    g.fillRect(...box)
    // A bright edge where the light touches the outline.
    if (mood.rim) {
      m.setTransform(1, 0, 0, 1, 0, 0)
      m.globalCompositeOperation = 'source-over'
      m.clearRect(...box)
      m.drawImage(layer, ...box, ...box)
      m.globalCompositeOperation = 'source-in'
      m.fillStyle = mood.rim
      m.fillRect(...box)
      m.globalCompositeOperation = 'destination-out'
      const off = clamp(f.height * 0.0075 * k, 1.6, 9)
      m.drawImage(layer, ...box, box[0] - side * off, box[1] + off * 0.8, box[2], box[3])
      if (box[0] === 0) m.clearRect(0, 0, off + 2, height)
      if (box[0] + box[2] >= width) m.clearRect(width - off - 2, 0, off + 2, height)
      if (box[1] === 0) m.clearRect(0, 0, width, off + 2)
      if (box[1] + box[3] >= height) m.clearRect(0, height - off - 2, width, off + 2)
      g.drawImage(mask, ...box, ...box)
    }
    g.restore()
    target.drawImage(layer, ...box, ...box)
    return where
  }
  // ---------------------------------------------------------------- the places

  /** The light of a scene: sky from top to bottom, what the distance fades to, and how it falls. */
  const lights = {
    morning: {
      sky: ['#8fb9c9', '#f3cfae', '#fdeccb'],
      air: '#f0d3b8',
      tint: '#ffe2b8',
      much: 0.12,
      sun: '#fff3cf',
      side: 1,
      light: 'rgba(255,226,160,.34)',
      shade: 'rgba(84,64,130,.26)',
      rim: 'rgba(255,244,210,.8)',
      edge: 'rgba(90,50,40,.26)',
    },
    day: {
      sky: ['#6fb3cf', '#a9d5d8', '#eef0d8'],
      air: '#c4dcd8',
      tint: '#ffffff',
      much: 0,
      sun: '#fffbe6',
      side: 1,
      light: 'rgba(255,246,205,.28)',
      shade: 'rgba(52,62,130,.22)',
      rim: 'rgba(255,253,230,.75)',
      edge: 'rgba(40,50,80,.2)',
    },
    evening: {
      sky: ['#46467a', '#c4676a', '#f6b26b'],
      air: '#c97a70',
      tint: '#f08a5a',
      much: 0.2,
      sun: '#ffd58a',
      side: -1,
      light: 'rgba(255,170,90,.42)',
      shade: 'rgba(52,30,96,.42)',
      rim: 'rgba(255,206,130,.9)',
      edge: 'rgba(50,20,60,.4)',
    },
    night: {
      sky: ['#0f1534', '#22315f', '#40588a'],
      air: '#2f4474',
      tint: '#141f4c',
      much: 0.56,
      sun: '#f3efd6',
      side: -1,
      light: 'rgba(150,185,255,.16)',
      shade: 'rgba(8,10,44,.46)',
      rim: 'rgba(176,206,255,.55)',
      edge: 'rgba(4,6,26,.55)',
      stars: true,
      dark: 0.34,
    },
    rain: {
      sky: ['#5f7384', '#8b9ca3', '#b9c2bd'],
      air: '#93a3a8',
      tint: '#6d8290',
      much: 0.26,
      sun: null,
      side: 1,
      light: 'rgba(210,228,232,.16)',
      shade: 'rgba(28,40,72,.34)',
      rim: 'rgba(222,238,240,.5)',
      edge: 'rgba(20,30,50,.4)',
      falls: 'rain',
    },
    snow: {
      sky: ['#8295b0', '#b9c5d4', '#e9ebe9'],
      air: '#c9d3df',
      tint: '#b9cbe2',
      much: 0.22,
      sun: null,
      side: 1,
      light: 'rgba(255,255,255,.22)',
      shade: 'rgba(48,60,112,.28)',
      rim: 'rgba(255,255,255,.75)',
      edge: 'rgba(40,50,90,.26)',
      falls: 'snow',
    },
  }

  /** The brushes for one layer of a place. `deep` is 0 for the sky and 1 where the actors stand. */
  function painter(g, mood, deep, seed) {
    const tone = (c) => blend(blend(c, mood.air, (1 - deep) * 0.62), mood.tint, mood.much)
    let next = seed * 13.7
    const roll = (a = 0, b = 1) => a + luck((next += 1.17)) * (b - a)
    const brush = {
      deep,
      mood,
      roll,
      tone,
      g,
      shape: (points, color, more = {}) => shape(points, tone(color), { edge: 0.8, ...more }),
      stroke: (points, color, width = 1, dry = true) =>
        stroke(curve(points, false), tone(color), width, false, dry),
      oval,
      tube,
      curve,
      dark,
      pale,
      blend,
      /** Land with a soft top line from `x` to `to`. */
      land(y, high, color, x = -900, to = 2820, step = 170) {
        const top = []
        for (let k = x; k <= to; k += step)
          top.push([k, y - noise(k / 420, seed) * high - roll(0, high * 0.16)])
        return (
          shape(
            curve([...top], false).concat([
              [to, 900],
              [x, 900],
            ]),
            tone(color),
            { edge: 0, raw: true },
          ),
          stroke(curve(top, false), ink(tone(color)), 0.8),
          top
        )
      },
      tree(x, y, size, color = '#5f8f57', kind = 'round') {
        const h = size
        if (kind === 'pine') {
          brush.shape(
            tube(
              [
                [x, y + 4, h * 0.035],
                [x, y - h * 0.3, h * 0.03],
              ],
              [0, 0],
            ),
            '#6b4a3a',
          )
          for (let i = 0; i < 4; i++) {
            const w = h * (0.3 - i * 0.06),
              top = y - h * (0.42 + i * 0.19),
              low = y - h * (0.13 + i * 0.19)
            brush.shape(
              curve([
                [x, top],
                [x + w * 0.5, mix(top, low, 0.6)],
                [x + w, low],
                [x + w * 0.3, low - h * 0.02],
                [x, low + h * 0.015],
                [x - w * 0.36, low - h * 0.02],
                [x - w, low + h * 0.01],
                [x - w * 0.45, mix(top, low, 0.6)],
              ]),
              i % 2 ? pale(color, 0.06) : color,
              { raw: true },
            )
          }
          return
        }
        if (kind === 'birch') {
          brush.shape(
            tube(
              [
                [x, y + 4, h * 0.028],
                [x + h * 0.02, y - h * 0.5, h * 0.022],
                [x + h * 0.03, y - h * 0.9, h * 0.01],
              ],
              [0, 1],
            ),
            '#e9e2d2',
          )
          for (let i = 0; i < 7; i++)
            brush.stroke(
              [
                [x - h * 0.02, y - h * (0.08 + i * 0.09)],
                [x, y - h * (0.085 + i * 0.09)],
                [x + h * roll(0, 0.02), y - h * (0.08 + i * 0.09)],
              ],
              '#4a3d3a',
              1.6,
            )
        } else {
          const lean = roll(-0.05, 0.05) * h
          brush.shape(
            tube(
              [
                [x, y + 6, h * 0.05],
                [x + lean * 0.4, y - h * 0.3, h * 0.034],
                [x + lean, y - h * 0.62, h * 0.02],
              ],
              [0, 1],
            ),
            '#6b4a3a',
          )
          brush.stroke(
            [
              [x + lean * 0.4, y - h * 0.32],
              [x + h * 0.08, y - h * 0.46],
              [x + h * 0.15, y - h * 0.56],
            ],
            '#5a3d31',
            3,
          )
        }
        // The crown: some large dabs, darker below and lighter towards the light.
        const dabs = Array.from({ length: 9 }, (_, i) => [
          x + roll(-0.24, 0.26) * h,
          y - h * (0.52 + (i / 9) * 0.38 + roll(-0.05, 0.05)),
          h * roll(0.13, 0.2),
        ])
        dabs.forEach(([a, b, r], i) =>
          brush.shape(
            shaggy(curve(oval(a, b, r, r * 0.84, 0, 9)), r * 0.12, r * 0.24),
            i < 3 ? dark(color, 0.22) : i > 6 ? pale(color, 0.16) : color,
            { raw: true, edge: i > 4 ? 0.7 : i < 3 ? 0.6 : 0 },
          ),
        )
      },
      bush(x, y, size, color = '#4f7f52') {
        for (const [a, b, r] of [
          [-0.5, 0.3, 0.45],
          [0.5, 0.26, 0.42],
          [0, 0.42, 0.6],
        ])
          brush.shape(
            shaggy(
              curve(oval(x + a * size, y - b * size, r * size, r * size * 0.78, 0, 9)),
              size * 0.05,
              size * 0.12,
            ),
            color,
            { raw: true },
          )
      },
      grass(x, y, size, color = '#4d7a45', blades = 6) {
        for (let i = 0; i < blades; i++) {
          const a = roll(-0.7, 0.7),
            h = size * roll(0.6, 1.1),
            bx = x + (i - blades / 2) * size * 0.16
          stroke(
            curve(
              [
                [bx, y + 3],
                [bx + a * h * 0.3, y - h * 0.5],
                [bx + a * h * 0.8, y - h],
              ],
              false,
            ),
            tone(color),
            1.9,
            false,
            false,
          )
        }
      },
      flower(x, y, size, color) {
        stroke(
          curve(
            [
              [x, y],
              [x + 1, y - size * 0.5],
              [x + 3, y - size],
            ],
            false,
          ),
          tone('#4d7a45'),
          1.2,
          false,
          false,
        )
        for (let i = 0; i < 5; i++)
          brush.shape(
            oval(
              x + 3 + Math.cos(i * 1.257) * size * 0.2,
              y - size + Math.sin(i * 1.257) * size * 0.2,
              size * 0.15,
              size * 0.13,
              0,
              7,
            ),
            color,
            { edge: 0.4 },
          )
        brush.shape(oval(x + 3, y - size, size * 0.1, size * 0.1, 0, 7), '#f2c14e', { edge: 0 })
      },
      cloud(x, y, size, color = '#fff6e4') {
        const list = []
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI + (i / 12) * Math.PI
          list.push([
            x + Math.cos(a) * size,
            y + Math.sin(a) * size * (0.3 + Math.abs(Math.sin(i * 1.7 + x)) * 0.2),
          ])
        }
        shape(
          [...list, [x + size * 0.6, y + size * 0.1], [x - size * 0.6, y + size * 0.1]],
          blend(blend(color, mood.sky[1], 0.25), mood.tint, mood.much * 0.6),
          { edge: 0 },
        )
      },
      house(x, y, w, h, color, roof = '#8d4a3f') {
        const lit = mood.stars || mood.dark
        brush.shape(
          [
            [x, y + 6],
            [x, y - h],
            [x + w, y - h - roll(-6, 6)],
            [x + w, y + 6],
          ]
            .flatMap((p, i, l) => [
              p,
              [mix(p[0], l[(i + 1) % 4][0], 0.5), mix(p[1], l[(i + 1) % 4][1], 0.5)],
            ])
            .reduce((out, p) => (out.push(p), out), []),
          color,
          { raw: true, edge: 1 },
        )
        const top = y - h - w * roll(0.34, 0.5)
        brush.shape(
          [
            [x - w * 0.07, y - h + 5],
            [x + w * 0.5, top],
            [x + w * 1.07, y - h + 3],
          ],
          roof,
          { raw: true, edge: 1 },
        )
        for (let i = 1; i < 5; i++)
          brush.stroke(
            [
              [mix(x, x + w * 0.5, i / 5), mix(y - h, top, i / 5)],
              [x + w * 0.5, mix(y - h, top, i / 5) + 3],
              [mix(x + w, x + w * 0.5, i / 5), mix(y - h, top, i / 5)],
            ],
            dark(roof, 0.35),
            0.8,
          )
        const rows = Math.max(1, Math.round(h / 150)),
          cols = Math.max(1, Math.round(w / 92))
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const wx = x + (w / cols) * (c + 0.5) - 19,
              wy = y - h + 34 + r * 138
            if (r === rows - 1 && c === Math.floor(cols / 2) && rows * cols > 1) {
              brush.shape(
                [
                  [wx - 6, y + 4],
                  [wx - 6, y - 92],
                  [wx + 18, y - 104],
                  [wx + 44, y - 92],
                  [wx + 44, y + 4],
                ],
                dark(roof, 0.2),
                { raw: true },
              )
              brush.shape(oval(wx + 34, y - 44, 3, 3, 0, 7), '#f2c14e', { edge: 0 })
              continue
            }
            const on = lit && roll() > 0.4
            const glass = on ? '#ffd079' : tone('#5f7f92')
            shape(
              [
                [wx, wy],
                [wx + 38, wy],
                [wx + 38, wy + 54],
                [wx, wy + 54],
              ],
              glass,
              { raw: true, edge: 0.9 },
            )
            if (on) brush.glows.push([wx + 19, wy + 27, 120])
            brush.stroke(
              [
                [wx + 19, wy],
                [wx + 19, wy + 27],
                [wx + 19, wy + 54],
              ],
              '#f3e6cf',
              1.5,
              false,
            )
            brush.stroke(
              [
                [wx - 5, wy + 57],
                [wx + 19, wy + 56],
                [wx + 43, wy + 57],
              ],
              '#f3e6cf',
              2.2,
              false,
            )
          }
      },
      glows: [],
    }
    return brush
  }

  /** Places. Each one paints its layers from far to near: `layer(deep, paint)`. y = 0 is the ground. */
  const sets = {
    meadow({ layer }) {
      layer(0.18, (b) => (b.land(-190, 90, '#7fa88a'), b.land(-120, 70, '#74a077')))
      layer(0.42, (b) => {
        b.land(-88, 46, '#7bac68')
        for (let i = 0; i < 7; i++)
          b.tree(
            b.roll(-500, 2500),
            -76,
            b.roll(130, 210),
            i % 3 ? '#5f9158' : '#8a9f4a',
            i % 3 === 1 ? 'pine' : 'round',
          )
      })
      layer(0.72, (b) => {
        b.land(-46, 26, '#8fb760')
        b.tree(140, -30, 430, '#6a9c50')
        b.tree(1880, -34, 350, '#87a14c')
        for (let i = 0; i < 5; i++) b.bush(b.roll(-300, 2300), -30, b.roll(50, 90), '#5d8f55')
      })
      layer(1, (b) => {
        b.land(-10, 10, '#9dbf5e')
        for (let i = 0; i < 70; i++)
          b.grass(b.roll(-700, 2700), b.roll(6, 230), b.roll(16, 30), i % 2 ? '#6f9a48' : '#80a94f')
        for (let i = 0; i < 26; i++)
          b.flower(
            b.roll(-600, 2600),
            b.roll(20, 220),
            b.roll(16, 26),
            ['#e8604c', '#fff2dc', '#7a6cc4'][i % 3],
          )
      })
      layer(1.4, (b) => {
        for (let i = 0; i < 14; i++) b.grass(b.roll(-600, 2700), 300, b.roll(110, 190), '#4d7a3f', 8)
      })
    },
    forest({ layer }) {
      layer(0.2, (b) => {
        for (let i = 0; i < 22; i++)
          b.tree(-600 + i * 145 + b.roll(-40, 40), -60, b.roll(380, 600), '#6f9a86', 'pine')
        b.land(-60, 20, '#7ea58c')
      })
      layer(0.5, (b) => {
        for (let i = 0; i < 10; i++)
          b.tree(-500 + i * 300 + b.roll(-70, 70), -36, b.roll(560, 820), '#4f8062', 'pine')
        for (let i = 0; i < 5; i++)
          b.tree(-380 + i * 610 + b.roll(-60, 60), -34, b.roll(600, 760), '#6d8f4c', 'birch')
        b.land(-38, 18, '#5f8a5c')
      })
      layer(0.78, (b) => {
        for (const x of [-120, 330, 1650, 2140]) {
          const w = b.roll(38, 60)
          b.shape(
            tube(
              [
                [x - 14, 30, w * 1.5],
                [x, -80, w],
                [x + 10, -500, w * 0.86],
                [x + 4, -1300, w * 0.8],
              ],
              [0, 0],
            ),
            '#5c4136',
          )
          for (let i = 0; i < 7; i++)
            b.stroke(
              [
                [x + b.roll(-0.6, 0.4) * w, -90 - i * 120],
                [x + b.roll(-0.4, 0.5) * w, -140 - i * 120],
                [x + b.roll(-0.5, 0.5) * w, -190 - i * 120],
              ],
              '#3a2823',
              1.7,
            )
        }
        b.land(-22, 14, '#567d4c')
        for (let i = 0; i < 6; i++) b.bush(b.roll(-300, 2300), -14, b.roll(50, 100), '#47734c')
      })
      layer(1, (b) => {
        b.land(-6, 10, '#6d8f4e')
        for (let i = 0; i < 60; i++)
          b.grass(b.roll(-700, 2700), b.roll(8, 230), b.roll(16, 34), i % 2 ? '#50743f' : '#618549')
        for (let i = 0; i < 9; i++) {
          const x = b.roll(-400, 2400),
            y = b.roll(14, 160),
            r = b.roll(10, 20)
          b.shape(
            tube(
              [
                [x, y, r * 0.34],
                [x, y - r * 1.3, r * 0.28],
              ],
              [0.2, 0],
            ),
            '#f1e3c9',
          )
          b.shape(
            [
              [x - r, y - r * 1.1],
              [x - r * 0.7, y - r * 1.8],
              [x, y - r * 2.1],
              [x + r * 0.7, y - r * 1.8],
              [x + r, y - r * 1.1],
              [x, y - r * 0.95],
            ],
            '#d3543f',
          )
        }
      })
      layer(1.45, (b) => {
        for (const [x, s] of [
          [-300, 1],
          [2220, -1],
        ])
          for (let i = 0; i < 6; i++)
            b.shape(
              tube(
                [
                  [x, 320, 12],
                  [x + s * (60 + i * 44), 90 - i * 46, 26],
                  [x + s * (150 + i * 56), 40 - i * 40, 3],
                ],
                [0, 1],
              ),
              '#2f5140',
              { edge: 0 },
            )
      })
    },
    street({ layer }) {
      layer(0.25, (b) => {
        for (let i = 0; i < 13; i++)
          b.house(
            -700 + i * 235 + b.roll(-20, 20),
            -40,
            b.roll(170, 230),
            b.roll(330, 560),
            ['#b58f86', '#a7a08f', '#8c95a5'][i % 3],
            '#7a5a58',
          )
        b.land(-40, 4, '#8a8a88')
      })
      layer(0.62, (b) => {
        const colors = ['#d9a05b', '#c4695a', '#7f9f97', '#e2c48a', '#a8748c', '#6f8db0']
        for (let i = 0, x = -520; x < 2500; i++) {
          const w = b.roll(210, 330)
          b.house(x, -22, w, b.roll(270, 440), colors[i % 6], ['#8d4a3f', '#5d4a63', '#6b4a3a'][i % 3])
          x += w + (i % 3 === 2 ? 150 : 8)
        }
        b.land(-20, 3, '#a39a8c')
      })
      layer(1, (b) => {
        b.land(-4, 3, '#b8ab98')
        b.shape(
          [
            [-900, 96],
            [900, 92],
            [2820, 97],
            [2820, 116],
            [900, 112],
            [-900, 116],
          ],
          '#8d8276',
          { raw: true },
        )
        b.shape(
          [
            [-900, 116],
            [2820, 116],
            [2820, 700],
            [-900, 700],
          ],
          '#6f6a70',
          { raw: true, edge: 0 },
        )
        for (let i = 0; i < 60; i++) {
          const x = b.roll(-800, 2700),
            y = b.roll(10, 84)
          b.stroke(
            [
              [x, y],
              [x + 24, y + 1],
              [x + 46, y],
            ],
            '#8d8276',
            0.9,
          )
        }
        for (const x of [330, 1560]) {
          b.shape(
            tube(
              [
                [x, 6, 9],
                [x, -60, 6],
                [x, -420, 5],
              ],
              [0, 0],
            ),
            '#3b3f4d',
          )
          b.stroke(
            [
              [x, -416],
              [x + 26, -446],
              [x + 60, -440],
            ],
            '#3b3f4d',
            4,
            false,
          )
          b.shape(
            [
              [x + 40, -440],
              [x + 82, -440],
              [x + 74, -398],
              [x + 48, -398],
            ],
            b.mood.dark ? '#ffdf94' : '#dfe3da',
            { raw: true },
          )
          if (b.mood.dark) b.glows.push([x + 61, -415, 420])
        }
      })
    },
    room({ layer, mood }) {
      layer(0.86, (b) => {
        const wall = b.mood.wall ?? '#cf9f7a'
        b.shape(
          [
            [-1100, -1500],
            [3000, -1500],
            [3000, 40],
            [-1100, 40],
          ],
          wall,
          { raw: true, edge: 0 },
        )
        for (let x = -1060; x < 3000; x += 84)
          b.stroke(
            [
              [x, -1400],
              [x + 2, -700],
              [x, -20],
            ],
            dark(wall, 0.12),
            1.6,
          )
        // The window with what is outside.
        const [x, y, w, h] = [1120, -800, 430, 480]
        const g = b.g,
          fall = g.createLinearGradient(0, y, 0, y + h)
        mood.sky.forEach((c, i) => fall.addColorStop(i / 2, c))
        shape(
          [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ],
          '#ffffff',
          { raw: true, edge: 0 },
        )
        g.fillStyle = fall
        g.fillRect(x, y, w, h)
        for (const [k, c] of [
          [0.72, '#7f9f8a'],
          [0.86, '#5f8a68'],
        ])
          shape(
            [
              [x, y + h * k],
              [x + w * 0.3, y + h * (k - 0.08)],
              [x + w * 0.7, y + h * k],
              [x + w, y + h * (k - 0.06)],
              [x + w, y + h],
              [x, y + h],
            ],
            b.tone(c),
            { raw: true, edge: 0 },
          )
        for (const l of [
          [
            [x, y],
            [x + w, y],
          ],
          [
            [x, y + h],
            [x + w, y + h],
          ],
          [
            [x, y],
            [x, y + h],
          ],
          [
            [x + w, y],
            [x + w, y + h],
          ],
          [
            [x + w / 2, y],
            [x + w / 2, y + h],
          ],
          [
            [x, y + h * 0.42],
            [x + w, y + h * 0.42],
          ],
        ])
          b.shape(
            tube(
              [
                [...l[0], 9],
                [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2, 9],
                [...l[1], 9],
              ],
              [0.6, 0.6],
            ),
            '#f2e4c8',
          )
        for (const k of [-1, 1]) {
          const cx = k < 0 ? x - 14 : x + w + 14
          b.shape(
            [
              [cx - k * 90, y - 46],
              [cx + k * 40, y - 46],
              [cx + k * 46, y + h * 0.4],
              [cx + k * 58, y + h + 60],
              [cx - k * 24, y + h + 66],
              [cx - k * 40, y + h * 0.4],
            ],
            '#b8483e',
          )
          for (let i = 0; i < 3; i++)
            b.stroke(
              [
                [cx - k * (50 - i * 30), y - 36],
                [cx - k * (22 - i * 24), y + h * 0.5],
                [cx + k * i * 20, y + h + 52],
              ],
              '#7c2f30',
              1.3,
            )
        }
        // A shelf with books and a plant, and a picture.
        b.shape(
          [
            [330, -640],
            [800, -640],
            [800, -622],
            [330, -622],
          ],
          '#7a4f3a',
          { raw: true },
        )
        let bx = 350
        for (let i = 0; bx < 640; i++) {
          const bw = b.roll(16, 34),
            bh = b.roll(70, 118)
          b.shape(
            [
              [bx, -640],
              [bx, -640 - bh],
              [bx + bw, -640 - bh],
              [bx + bw, -640],
            ],
            ['#c4554a', '#e0b04c', '#4f7f86', '#8a5a86', '#e9dcc0'][i % 5],
            { raw: true },
          )
          bx += bw + 2
        }
        b.shape(
          [
            [690, -640],
            [682, -690],
            [748, -690],
            [740, -640],
          ],
          '#d2744b',
          { raw: true },
        )
        for (let i = 0; i < 8; i++)
          b.shape(
            tube(
              [
                [715, -688, 3],
                [715 + (i - 3.5) * 13, -745 - b.roll(0, 30), 9],
                [715 + (i - 3.5) * 24, -752 + b.roll(-26, 30), 2],
              ],
              [0, 1],
            ),
            '#5d8f55',
          )
        b.shape(
          [
            [-20, -760],
            [190, -770],
            [194, -560],
            [-16, -552],
          ],
          '#7a4f3a',
          { raw: true },
        )
        b.shape(
          [
            [0, -742],
            [174, -750],
            [176, -578],
            [4, -572],
          ],
          '#e9d6a8',
          { raw: true, edge: 0 },
        )
        b.tree(90, -590, 120, '#7a9a5a')
      })
      layer(1, (b) => {
        b.shape(
          [
            [-1100, -30],
            [3000, -30],
            [3000, -2],
            [-1100, -2],
          ],
          '#efe0c2',
          { raw: true },
        )
        b.shape(
          [
            [-1100, -2],
            [3000, -2],
            [3000, 700],
            [-1100, 700],
          ],
          '#96613f',
          { raw: true, edge: 0 },
        )
        for (let i = 0; i < 7; i++)
          b.stroke(
            [
              [-1100, 14 + i * i * 9],
              [900, 15 + i * i * 9],
              [3000, 14 + i * i * 9],
            ],
            '#6b4029',
            1.2,
          )
        for (let i = 0; i < 40; i++) {
          const y = 14 + Math.floor(b.roll(0, 6)) ** 2 * 9,
            x = b.roll(-900, 2900)
          b.stroke(
            [
              [x, y],
              [x + 5, y + 14],
              [x + 2, y + 26],
            ],
            '#6b4029',
            1,
          )
        }
        b.shape(oval(980, 92, 620, 62, 0, 22), '#3f6a78')
        b.shape(oval(980, 92, 540, 48, 0, 22), '#e2b45e', { edge: 0.5 })
        b.shape(oval(980, 92, 480, 39, 0, 22), '#3f6a78', { edge: 0.4 })
      })
    },
    beach({ layer }) {
      layer(0.12, (b) => {
        b.shape(
          [
            [-1200, -230],
            [3000, -230],
            [3000, 200],
            [-1200, 200],
          ],
          '#4f97a8',
          { raw: true, edge: 0 },
        )
        for (let i = 0; i < 80; i++) {
          const y = -224 + b.roll() ** 2 * 200,
            x = b.roll(-1000, 2900),
            w = b.roll(20, 110)
          b.stroke(
            [
              [x, y],
              [x + w / 2, y - 2],
              [x + w, y],
            ],
            i % 3 ? '#8fcbd0' : '#2f7288',
            1.6,
          )
        }
      })
      layer(0.34, (b) =>
        b.shape(
          [
            [1500, -226],
            [1590, -330],
            [1700, -372],
            [1830, -330],
            [1900, -300],
            [2050, -226],
          ],
          '#7a8a78',
        ),
      )
      layer(0.7, (b) => {
        b.land(-64, 12, '#f4ead2')
        b.land(-46, 12, '#d9b67a')
        for (const x of [180, 1960])
          for (let i = 0; i < 12; i++) b.grass(x + b.roll(-110, 110), -40, b.roll(50, 100), '#8a9a58', 6)
      })
      layer(1, (b) => {
        b.land(-6, 9, '#e9c98c')
        for (let i = 0; i < 90; i++) {
          const x = b.roll(-800, 2700),
            y = b.roll(10, 230)
          b.stroke(
            [
              [x, y],
              [x + 16, y - 2],
              [x + 34, y],
            ],
            '#c39a5c',
            0.9,
          )
        }
        for (let i = 0; i < 8; i++) {
          const x = b.roll(-300, 2300),
            y = b.roll(20, 200),
            r = b.roll(8, 14)
          b.shape(
            [
              [x - r, y],
              [x - r * 0.8, y - r * 0.9],
              [x, y - r * 1.3],
              [x + r * 0.8, y - r * 0.9],
              [x + r, y],
              [x, y + r * 0.2],
            ],
            ['#f3e3d2', '#e59a86'][i % 2],
          )
        }
      })
      layer(1.4, (b) => {
        for (const x of [-200, 2000])
          for (let i = 0; i < 7; i++) b.grass(x + b.roll(-200, 200), 310, b.roll(150, 240), '#7a8a4c', 8)
      })
    },
    plain({ layer }) {
      layer(1, (b) => b.land(-2, 3, b.mood.floor ?? '#d9b48a'))
    },
  }

  /** Things that stand in a scene or that somebody holds. `b` has the brushes, y = 0 is below. */
  const props = {
    lantern: {
      pose: 'lantern',
      glow: 460,
      at: [0, 26],
      size: 1.5,
      draw(b) {
        b.stroke(
          [
            [0, -34],
            [-9, -22],
            [-12, -8],
          ],
          '#3a3038',
          2.4,
        )
        b.stroke(
          [
            [0, -34],
            [9, -22],
            [12, -8],
          ],
          '#3a3038',
          2.4,
        )
        b.shape(
          [
            [-13, -8],
            [13, -8],
            [15, 22],
            [-15, 22],
          ],
          '#ffd874',
          { raw: true },
        )
        b.shape(
          [
            [-5, 16],
            [0, -2],
            [5, 16],
            [0, 20],
          ],
          '#fff6d6',
          { edge: 0 },
        )
        b.shape(
          [
            [-17, 21],
            [17, 21],
            [15, 29],
            [-15, 29],
          ],
          '#4a3a44',
          { raw: true },
        )
        b.shape(
          [
            [-16, -8],
            [0, -20],
            [16, -8],
          ],
          '#4a3a44',
          { raw: true },
        )
      },
    },
    balloon: {
      pose: 'lantern',
      draw(b, t) {
        const w = Math.sin(t * 1.4) * 10
        b.stroke(
          [
            [0, 4],
            [w * 0.4 + 6, -80],
            [w, -160],
          ],
          '#5a4a55',
          1.1,
          false,
        )
        b.shape(
          [
            [w, -160],
            [w - 40, -206],
            [w - 38, -254],
            [w, -276],
            [w + 38, -254],
            [w + 40, -206],
          ],
          '#e2553f',
        )
        b.shape(oval(w - 14, -244, 7, 13, 0.5, 8), '#ff9d84', { edge: 0 })
      },
    },
    book: {
      pose: 'hold',
      draw(b) {
        b.shape(
          [
            [-34, -16],
            [0, -8],
            [34, -16],
            [34, 26],
            [0, 34],
            [-34, 26],
          ],
          '#7a4a8c',
          { raw: true },
        )
        b.shape(
          [
            [-30, -20],
            [0, -12],
            [30, -20],
            [30, 20],
            [0, 28],
            [-30, 20],
          ],
          '#fbf1da',
          { raw: true },
        )
        for (let i = 0; i < 4; i++)
          for (const k of [-1, 1])
            b.stroke(
              [
                [k * 6, -4 + i * 7],
                [k * 16, -7 + i * 7],
                [k * 25, -9 + i * 7],
              ],
              '#a89a8c',
              0.7,
            )
      },
    },
    cup: {
      pose: 'hold',
      draw(b, t) {
        b.shape(
          [
            [-15, -14],
            [15, -14],
            [12, 16],
            [-12, 16],
          ],
          '#e9e0cc',
          { raw: true },
        )
        b.stroke(
          [
            [14, -8],
            [25, -4],
            [13, 9],
          ],
          '#e9e0cc',
          4,
          false,
        )
        for (const k of [-5, 5])
          b.stroke(
            [
              [k, -20],
              [k + Math.sin(t * 3 + k) * 5, -34],
              [k, -48],
            ],
            '#fff8ea',
            1.6,
          )
      },
    },
    flower: {
      pose: 'give',
      draw(b) {
        b.stroke(
          [
            [0, 22],
            [2, -10],
            [5, -40],
          ],
          '#5d8f55',
          2.4,
          false,
        )
        b.shape(
          [
            [2, -4],
            [18, -18],
            [22, -8],
          ],
          '#6fa35f',
        )
        for (let i = 0; i < 7; i++)
          b.shape(
            oval(5 + Math.cos(i * 0.898) * 12, -46 + Math.sin(i * 0.898) * 12, 8, 7, 0, 8),
            '#f0705a',
          )
        b.shape(oval(5, -46, 7, 7, 0, 8), '#f6c552')
      },
    },
    umbrella: {
      pose: 'shelter',
      draw(b) {
        b.stroke(
          [
            [0, 40],
            [0, -120],
            [0, -330],
          ],
          '#4a3a44',
          3.4,
          false,
        )
        b.shape(
          [
            [-196, -262],
            [-168, -334],
            [-92, -384],
            [0, -402],
            [92, -384],
            [168, -334],
            [196, -262],
            [146, -280],
            [99, -260],
            [50, -280],
            [0, -262],
            [-50, -280],
            [-99, -260],
            [-146, -280],
          ],
          '#d8503f',
        )
        for (const k of [-99, 0, 99])
          b.stroke(
            [
              [k, -262],
              [k * 0.72, -336],
              [0, -400],
            ],
            '#8a2c2a',
            1.1,
          )
      },
    },
    letter: {
      pose: 'hold',
      draw(b) {
        b.shape(
          [
            [-28, -18],
            [28, -18],
            [28, 18],
            [-28, 18],
          ],
          '#fbf1da',
          { raw: true },
        )
        b.stroke(
          [
            [-28, -18],
            [0, 6],
            [28, -18],
          ],
          '#8c7a6a',
          1.2,
          false,
        )
        b.shape(oval(0, 3, 6, 6, 0, 8), '#d8503f')
      },
    },
    ball: {
      pose: 'hold',
      draw(b) {
        b.shape(oval(0, 0, 28, 28, 0, 14), '#e2553f')
        b.stroke(
          [
            [-26, -8],
            [0, 2],
            [27, -6],
          ],
          '#fff2dc',
          5,
          false,
        )
      },
    },
    star: {
      pose: 'hold',
      glow: 380,
      draw(b, t) {
        const r = 26 + Math.sin(t * 5) * 1.5
        b.shape(
          Array.from({ length: 10 }, (_, i) => [
            Math.sin(i * 0.6283) * (i % 2 ? r * 0.5 : r),
            -Math.cos(i * 0.6283) * (i % 2 ? r * 0.5 : r),
          ]),
          '#ffdf7a',
          { raw: true },
        )
      },
    },
    bench: {
      draw(b) {
        for (const x of [-96, 96])
          b.shape(
            tube(
              [
                [x, 0, 5],
                [x, -30, 5],
                [x, -66, 5],
              ],
              [0, 0],
            ),
            '#3b3f4d',
          )
        for (const y of [-68, -100, -124])
          b.shape(
            [
              [-124, y],
              [124, y - 2],
              [124, y + 13],
              [-124, y + 14],
            ],
            '#a8693f',
            { raw: true },
          )
      },
    },
    chair: {
      draw(b) {
        for (const [x, y] of [
          [-42, -196],
          [42, -96],
        ])
          b.shape(
            tube(
              [
                [x, 0, 5],
                [x, -60, 5],
                [x, y, 5],
              ],
              [0, 0.4],
            ),
            '#7a4f3a',
          )
        b.shape(
          [
            [-50, -98],
            [52, -98],
            [52, -84],
            [-50, -84],
          ],
          '#a8693f',
          { raw: true },
        )
        b.shape(
          [
            [-48, -196],
            [-34, -198],
            [-34, -136],
            [-48, -134],
          ],
          '#a8693f',
          { raw: true },
        )
      },
    },
    table: {
      draw(b) {
        for (const x of [-120, 120])
          b.shape(
            tube(
              [
                [x, 0, 7],
                [x, -80, 7],
                [x, -140, 8],
              ],
              [0, 0],
            ),
            '#7a4f3a',
          )
        b.shape(
          [
            [-160, -154],
            [160, -156],
            [160, -138],
            [-160, -136],
          ],
          '#a8693f',
          { raw: true },
        )
      },
    },
    box: {
      draw(b) {
        b.shape(
          [
            [-58, -84],
            [58, -84],
            [58, 0],
            [-58, 0],
          ],
          '#c08a54',
          { raw: true },
        )
        b.stroke(
          [
            [-58, -60],
            [0, -58],
            [58, -60],
          ],
          '#7a4f32',
          1.2,
        )
        b.shape(
          [
            [-10, -84],
            [10, -84],
            [10, -46],
            [-10, -46],
          ],
          '#e6c58d',
          { raw: true },
        )
      },
    },
    lamp: {
      glow: 620,
      at: [0, -300],
      draw(b) {
        b.shape(
          tube(
            [
              [0, 0, 26],
              [0, -8, 22],
            ],
            [0, 0.3],
          ),
          '#4a3a44',
        )
        b.shape(
          tube(
            [
              [0, -8, 4],
              [0, -120, 4],
              [0, -262, 4],
            ],
            [0, 0],
          ),
          '#4a3a44',
        )
        b.shape(
          [
            [-34, -330],
            [34, -330],
            [58, -258],
            [-58, -258],
          ],
          '#ffd98a',
          { raw: true },
        )
      },
    },
    fire: {
      glow: 720,
      at: [0, -40],
      draw(b, t) {
        for (const k of [-1, 1])
          b.shape(
            tube(
              [
                [-50 * k, 2, 9],
                [0, -10, 9],
                [46 * k, -18, 8],
              ],
              [0.5, 0.5],
            ),
            '#5c4136',
          )
        const f = Math.floor(t * 10)
        for (const [s, c] of [
          [1, '#ef6a35'],
          [0.66, '#f9a83f'],
          [0.36, '#fff0b0'],
        ])
          b.shape(
            [
              [-34 * s, -10],
              [-26 * s + luck(f) * 6, -52 * s],
              [-8 * s, -70 * s],
              [luck(f + 3) * 16 - 8, -122 * s - luck(f + 5) * 16],
              [16 * s, -66 * s],
              [30 * s - luck(f + 7) * 6, -46 * s],
              [34 * s, -10],
            ],
            c,
            { edge: s === 1 ? 0.8 : 0 },
          )
      },
    },
    tree: { draw: (b) => b.tree(0, 0, 640, '#6a9c50') },
    door: {
      draw(b) {
        b.shape(
          [
            [-84, 0],
            [-84, -330],
            [84, -330],
            [84, 0],
          ],
          '#efe0c2',
          { raw: true },
        )
        b.shape(
          [
            [-70, 0],
            [-70, -316],
            [70, -316],
            [70, 0],
          ],
          '#4f7f86',
          { raw: true },
        )
        b.shape(oval(48, -150, 7, 7, 0, 8), '#f2c14e')
      },
    },
  }
  // ---------------------------------------------------------------- the acting

  /** How somebody goes: length of a step in legs, steps per second, part on the ground, lift, lean. */
  const gaits = {
    walk: { step: 0.86, pace: 1.95, stance: 0.6, lift: 0.2, bob: 0.05, lean: 3, arms: 24 },
    trudge: { step: 0.62, pace: 1.35, stance: 0.66, lift: 0.1, bob: 0.07, lean: 7, bend: 13, arms: 10 },
    sneak: {
      step: 0.8,
      pace: 1.3,
      stance: 0.62,
      lift: 0.42,
      bob: 0.03,
      lean: 8,
      bend: 13,
      low: 0.26,
      arms: 12,
    },
    run: {
      step: 1.62,
      pace: 3.1,
      stance: 0.36,
      lift: 0.46,
      bob: 0.1,
      hop: 0.2,
      lean: 13,
      arms: 52,
      reach: 0.62,
    },
  }
  const list = (x) => Object.keys(x).join(', ')
  const numbers = ['lean', 'bend', 'low', 'hip', 'wide', 'sit', 'up', 'twist', 'shake', 'clap', 'raise']

  /** Reads what one actor does in one shot, and gives a function that says how he stands at a time. */
  function actor(f, text, shot) {
    const u = f.height / 100,
      { start, end, when, note } = shot
    const keys = { pose: [], face: [], look: [], turn: [], seat: [], thing: [] },
      moves = [],
      moments = []
    let x = 960,
      y = 60,
      facing = 1
    const known = `There are the poses ${list(poses)}; the feelings ${list(feelings)}; and at, walk, run, sneak, trudge, look, turn, jump, hop, nod, shake, startle, hold, drop.`
    for (const step of text
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      const words = step.split(/\s+/)
      const t = /^[@+\d.-]/.test(words[0]) ? when(words.shift(), start) : start
      if (words.length === 0) note(`"${step}" says when, but not what.`)
      // What is true at the start is no movement: he stands like that already.
      const begins = t <= start + 0.001 ? -9 : t
      const many = () =>
        words.length && Number.isFinite(Number(words[0])) ? Number(words.shift()) : undefined
      while (words.length) {
        const word = words.shift()
        if (word === 'at') {
          x = many() ?? x
          y = many() ?? y
          moves.push({ t0: t, t1: t, x0: x, x1: x, y0: y, y1: y })
        } else if (word === 'facing' || word === 'turn') {
          const to = words.shift()
          const side = { left: -1, right: 1, front: 0.01 }[to] ?? to
          if (typeof side === 'string' && !shot.has(side))
            note(`${f.name}: turn "${to}" is not left, right, front or somebody in this shot.`)
          keys.turn.push({ t: word === 'facing' ? -9 : t, to: side })
          if (typeof side === 'number') facing = Math.sign(side)
        } else if (gaits[word]) {
          const to = many()
          if (to === undefined) {
            note(`${f.name}: "${step}" needs a place, for example "${word} 700".`)
            continue
          }
          const g = gaits[word],
            y1 = words[0] !== 'in' ? (many() ?? y) : y
          let long = words[0] === 'in' ? (words.shift(), many()) : undefined
          const far = Math.hypot(to - x, y1 - y),
            size = g.step * f.legs * u
          // A whole number of half cycles, so that both feet end under the body.
          const halves = Math.max(1, Math.round(far / size))
          long ??= Math.max(0.45, halves / g.pace + 0.22)
          const before = moves.at(-1)
          if (before && before.t1 > t + 0.01)
            note(
              `${f.name}: "${step}" starts before the last way is over (it ends ${(before.t1 - start).toFixed(1)} s after the start).`,
            )
          facing = to < x ? -1 : 1
          if (Math.abs(to - x) > 1) keys.turn.push({ t: begins < 0 ? -9 : t - 0.06, to: facing })
          moves.push({ t0: t, t1: t + long, x0: x, x1: to, y0: y, y1, kind: word, halves })
          ;[x, y] = [to, y1]
        } else if (word === 'look') {
          const to = words.shift()
          const number = Number(to)
          if (
            !['left', 'right', 'up', 'down', 'front', 'away', 'free'].includes(to) &&
            !Number.isFinite(number) &&
            !shot.has(to)
          )
            note(
              `${f.name}: look "${to}" is not left, right, up, down, front, away, free, a place or somebody in this shot.`,
            )
          keys.look.push({ t: begins, to: Number.isFinite(number) ? number : to, own: true })
        } else if (word === 'jump' || word === 'hop') {
          const to = many() ?? x
          if (Math.abs(to - x) > 1) keys.turn.push({ t: t - 0.05, to: (facing = to < x ? -1 : 1) })
          const long = word === 'jump' ? 0.56 : 0.3
          moves.push({ t0: t + 0.24, t1: t + 0.24 + long, x0: x, x1: to, y0: y, y1: y, kind: 'air' })
          moments.push({ kind: 'jump', t, long, high: (word === 'jump' ? 0.3 : 0.09) * f.height })
          x = to
        } else if (['nod', 'startle'].includes(word) || word === 'shake') moments.push({ kind: word, t })
        else if (word === 'hold' && props[words[0]]) {
          const thing = words.shift()
          keys.thing.push({ t: begins, thing })
          keys.pose.push({ t: begins < 0 ? begins : t - 0.12, name: props[thing].pose ?? 'hold' })
        } else if (word === 'drop') {
          keys.thing.push({ t, thing: null })
          keys.pose.push({ t: t + 0.1, name: 'stand' })
        } else if (poses[word]) {
          keys.pose.push({ t: begins, name: word })
          if (word === 'sit') keys.seat.push({ t: begins, to: many() ?? 0 })
        } else if (feelings[word]) keys.face.push({ t: begins, name: word })
        else note(`${f.name}: "${word}" in "${step}" is not known. ${known}`)
      }
    }
    if (!moves.length || moves[0].t0 > start)
      moves.unshift({
        t0: -9,
        t1: -9,
        x0: moves[0]?.x0 ?? x,
        x1: moves[0]?.x0 ?? x,
        y0: moves[0]?.y0 ?? y,
        y1: moves[0]?.y0 ?? y,
      })
    // Nobody stares into the air: look at the one who speaks, or at the one spoken to.
    for (const line of shot.lines) {
      const other = line.who === f.name ? shot.nearest(f.name) : line.who
      if (other && other !== f.name && shot.has(other))
        keys.look.push({ t: line.from + (line.who === f.name ? -0.1 : 0.18), to: other })
      keys.look.push({ t: line.from + line.length + 1.4, to: 'free' })
    }
    keys.look.sort((a, b) => a.t - b.t)
    let own = false
    keys.look = keys.look.filter((k) => (k.own ? ((own = k.to !== 'free'), true) : !own))
    for (const k of ['pose', 'face', 'turn']) keys[k].sort((a, b) => a.t - b.t)

    /** Where he is, and how far the way has gone. */
    const place = (t) => {
      const m = moves.findLast((m) => t >= m.t0) ?? moves[0]
      const long = m.t1 - m.t0
      if (long <= 0 || t >= m.t1) return { x: m.x1, y: m.y1, m: null }
      const tau = t - m.t0,
        r = m.kind === 'air' ? 0 : Math.min(0.24, long / 3)
      // Speed goes up in the first moments and down in the last ones.
      const way = r
        ? (tau < r
            ? (tau * tau) / (2 * r)
            : tau > long - r
              ? long - r - (long - tau) ** 2 / (2 * r)
              : tau - r / 2) /
          (long - r)
        : tau / long
      return {
        x: mix(m.x0, m.x1, way),
        y: mix(m.y0, m.y1, way),
        m,
        way,
        soft: Math.min(1, tau / 0.2, (long - tau) / 0.22),
      }
    }
    const fold = (list, t, base, value, ease) => {
      let v = base
      for (const k of list) if (t > k.t) v = ease(v, value(k), t - k.t)
      return v
    }
    const turnAt = (t) =>
      fold(
        keys.turn,
        t,
        facingAtStart,
        (k) => (typeof k.to === 'number' ? k.to : Math.sign(shot.where(k.to, t).x - place(t).x) || 1),
        (a, b, d) => mix(a, b, smooth(d / 0.26)),
      )
    const facingAtStart = keys.turn[0] && keys.turn[0].t > start ? 1 : (keys.turn[0]?.to ?? 1)
    const extra = [...keys.turn, ...keys.face, ...keys.look.filter((k) => k.own)].map((k) => k.t + 0.02)
    /** The eyes close for a moment every few seconds, and when the head turns or the mood changes. */
    const blink = (t) => {
      const one = (at) => {
        const d = t - at
        return d < 0 || d > 0.2 ? 0 : d < 0.06 ? d / 0.06 : d < 0.1 ? 1 : 1 - (d - 0.1) / 0.1
      }
      let v = 0
      const i = Math.floor(t / 3.1)
      for (const k of [i - 1, i]) {
        const at = k * 3.1 + luck(k + f.seed) * 2.4
        v = Math.max(v, one(at), luck(k * 3 + f.seed) > 0.78 ? one(at + 0.28) : 0)
      }
      for (const at of extra) v = Math.max(v, one(at))
      return v
    }
    const lookTo = (k, t, here, body) => {
      if (typeof k.to === 'number') return [clamp((k.to - here.x) / 220, -1, 1), 0]
      if (k.to === 'left' || k.to === 'right') return [k.to === 'left' ? -1 : 1, 0]
      if (k.to === 'up' || k.to === 'down') return [body * 0.8, k.to === 'up' ? -17 : 17]
      if (k.to === 'front') return [body * 0.06, 0]
      if (k.to === 'away') return [-body * 0.55, 4]
      if (k.to === 'free' || !k.to) return [body * 0.8, 0]
      const o = shot.where(k.to, t),
        dx = o.x - here.x
      const high = here.y - f.height * 0.86 - (o.y - o.height * 0.86)
      return [clamp(dx / 170, -1, 1) * 0.94, clamp((-high / Math.max(170, Math.abs(dx))) * 30, -22, 22)]
    }

    const busy = (t) => keys.thing.findLast((k) => t >= k.t)?.thing
    function state(t) {
      const here = place(t)
      const body = turnAt(t),
        d = body < 0 ? -1 : 1
      const s = {
        x: here.x,
        y: here.y,
        turn: body,
        stretch: 0,
        dip: 0,
        legLift: 0,
        air: 0,
        headTilt: 0,
        nod: 0,
        wave: 0,
        swing: 0,
        t,
        light: shot.mood.side,
      }

      // The pose. The body goes first, then the head, the arms and the hands follow.
      const pose = {
        near: [...still.near],
        far: [...still.far],
        hands: ['rest', 'rest'],
        flip: [0, 0],
        shake: 0,
        clap: 0,
        raise: 0,
      }
      Object.assign(pose, Object.fromEntries(numbers.map((n) => [n, still[n] ?? 0])))
      for (const k of keys.pose) {
        if (t <= k.t) continue
        const to = poses[k.name],
          quick = k.name === 'recoil' || k.name === 'hide' ? 0.4 : 0.62
        const go = (lag) => act((t - k.t - lag) / quick, k.t < start ? 0 : 0.09)
        const [a, b, c] = [go(0), go(0.05), go(0.1)]
        for (const n of numbers)
          pose[n] = mix(
            pose[n],
            to[n],
            n === 'shake' || n === 'clap' ? clamp(c) : n === 'sit' ? clamp(smooth((t - k.t) / 0.5)) : a,
          )
        for (const i of [0, 1]) {
          pose.near[i] = mix(pose.near[i], to.near[i], b)
          pose.far[i] = mix(pose.far[i], to.far[i], c)
          pose.flip[i] = mix(pose.flip[i], to.flip?.[i] ?? 0, clamp(b))
        }
        if (b > 0.35) pose.hands = to.hands
      }
      s.pose = pose
      s.seat = fold(
        keys.seat,
        t,
        0,
        (k) => k.to,
        (a, b, d) => mix(a, b, smooth(d / 0.4)),
      )

      s.face = { ...feelings.calm }
      for (const k of keys.face) {
        if (t <= k.t) continue
        const v = k.t < start ? 1 : act((t - k.t) / 0.34, 0.05, 0.8)
        for (const n in s.face) s.face[n] = mix(s.face[n], feelings[k.name][n] ?? 0, v)
      }

      // The head. The eyes are there first.
      const settle = (list, quick, lag) => {
        let v = lookTo({ to: 'free' }, t, here, body)
        for (const k of list) {
          if (t <= k.t + lag) continue
          const to = lookTo(k, t, here, body),
            e = k.t < start ? 1 : smooth((t - k.t - lag) / quick)
          v = [mix(v[0], to[0], e), mix(v[1], to[1], e)]
        }
        return v
      }
      const head = settle(keys.look, 0.34, 0.07),
        eyes = settle(keys.look, 0.09, 0)
      s.look = clamp(head[0] * d, -1, 1)
      s.nod += head[1] * 0.8
      s.gaze = [
        clamp((eyes[0] - head[0]) * 1.8 * d + s.look * 0.45 + noise(t * 0.7, f.seed) * 0.12, -1, 1),
        clamp(eyes[1] / 20 + (eyes[1] - head[1]) / 12, -1, 1),
      ]
      s.blink = blink(t)

      // Small life: breath, weight from one foot to the other.
      const idle = 1 - (here.soft ?? 0)
      s.breath = Math.sin((t / 3.4) * TAU + f.seed)
      s.dip += (0.5 + s.breath * 0.5) * 0.35 * idle
      pose.hip += noise(t * 0.32, f.seed + 9) * 0.55 * idle
      s.headTilt += noise(t * 0.45, f.seed + 3) * 2.2
      pose.near[0] += noise(t * 0.5, f.seed + 5) * 2.4
      pose.far[0] += noise(t * 0.5, f.seed + 6) * 2.4
      s.wave += pose.shake * Math.sin(t * TAU * 1.75) * 21
      s.swing += pose.clap * (Math.sin(t * TAU * 2.9) * 13 - 4)

      // On the way: planted feet, a body that goes up and down, arms against the legs.
      if (here.m && gaits[here.m.kind]) {
        const g = gaits[here.m.kind],
          L = f.legs
        const phase = (here.way * here.m.halves) / 2,
          w = clamp(here.soft)
        const reach =
            Math.hypot(here.m.x1 - here.m.x0, here.m.y1 - here.m.y0) / u / Math.max(1, here.m.halves),
          a = Math.min(g.step * L * 1.1, reach) * g.stance
        const step = (p, k) => {
          p -= Math.floor(p)
          let fx, fy, turn
          if (p < g.stance) {
            const q = p / g.stance,
              up = smooth((q - 0.66) / 0.34)
            fx = mix(a, -a, q)
            turn = q < 0.14 ? mix(-16, 0, q / 0.14) : up * 38
            fy = -Math.sin(rad(up * 38)) * 6.5
          } else {
            const q = (p - g.stance) / (1 - g.stance)
            fx = mix(-a, a, smooth(q))
            turn = mix(38 + g.lift * 60 * Math.sin(q * Math.PI), -16, smooth(q))
            fy =
              -Math.sin(q ** 0.8 * Math.PI) * g.lift * L -
              Math.sin(rad(Math.max(0, turn))) * 6.5 * (1 - q)
          }
          return [fx + k * 1.6, fy, turn, w]
        }
        const zero = g.stance / 2
        s.near = step(phase + zero, -1)
        s.far = step(phase + zero + 0.5, 1)
        const wave = Math.cos(phase * 2 * TAU)
        s.dip += w * L * g.bob * (g.hop ? 0.5 + wave * 0.5 : 0.5 - wave * 0.5)
        if (g.hop) {
          s.y -= w * g.hop * L * u * (0.5 - wave * 0.5)
          s.stretch += w * 0.035 * -wave
        }
        const arms = g.arms * w * Math.sin(phase * TAU)
        const free = (p) => clamp(1 - Math.abs(p[0]) / 60)
        const [n, m] = [free(pose.near), free(pose.far)]
        pose.near[0] = mix(pose.near[0], pose.near[0] + arms, n)
        pose.far[0] = mix(pose.far[0], pose.far[0] - arms, m)
        if (g.reach) {
          pose.near[1] = mix(pose.near[1], g.reach, n * w)
          pose.far[1] = mix(pose.far[1], g.reach, m * w)
          pose.near[0] += 16 * n * w
          pose.far[0] += 16 * m * w
        }
        pose.lean += g.lean * w
        pose.bend += (g.bend ?? 0) * w
        pose.low += (g.low ?? 0) * w
        s.nod += wave * 1.6 * w
        s.headTilt += Math.sin(phase * TAU) * 1.8 * w
      }

      for (const m of moments) {
        const q = t - m.t
        if (q < 0) continue
        if (m.kind === 'jump') {
          // Down to gather strength, up long and thin, down soft and wide.
          const land = q - 0.24 - m.long
          if (q < 0.24) {
            const k = smooth(q / 0.18)
            s.dip += f.legs * 0.42 * k
            s.stretch -= 0.05 * k
            pose.near[0] -= 46 * k
            if (!busy(t)) pose.far[0] -= 46 * k
            pose.lean += 7 * k
          } else if (land < 0) {
            const k = (q - 0.24) / m.long
            s.y -= 4 * k * (1 - k) * m.high
            s.stretch += 0.12 * Math.abs(1 - 2 * k) ** 1.4
            s.legLift = Math.sin(k * Math.PI) * (m.high > 70 ? 1.5 : 0.5)
            s.air = Math.sin(Math.min(1, k * 1.5) * Math.PI)
            const arms = Math.sin(Math.min(1, k * 1.15) * Math.PI)
            pose.near[0] += 105 * arms * -0.4
            if (!busy(t)) pose.far[0] += 105 * arms
          } else if (land < 0.6) {
            const k = Math.exp(-land * 9) * Math.cos(land * 15)
            s.dip += f.legs * 0.34 * k
            s.stretch -= 0.09 * k
          }
        }
        if (m.kind === 'startle' && q < 0.9) {
          const k =
            q < 0.09
              ? -smooth(q / 0.09)
              : Math.exp(-(q - 0.09) * 5.5) *
                Math.cos((q - 0.09) * 13) *
                (q < 0.17 ? smooth((q - 0.09) / 0.08) * 2 - 1 : 1)
          s.stretch += 0.1 * k
          s.dip -= Math.min(0, k) * f.legs * 0.16
          if (q > 0.1 && q < 0.32) s.y -= Math.sin(((q - 0.1) / 0.22) * Math.PI) * f.height * 0.045
        }
        if (m.kind === 'nod' && q < 0.95)
          s.nod += 13 * Math.sin((q / 0.95) * TAU * 1.5) * Math.sin((q / 0.95) * Math.PI) ** 0.5
        if (m.kind === 'shake' && q < 1.15)
          s.look = clamp(
            s.look + 0.42 * Math.sin((q / 1.15) * TAU * 2) * Math.sin((q / 1.15) * Math.PI) ** 0.5,
            -1,
            1,
          )
      }

      // Laughing shakes the shoulders, fear makes the whole body tremble.
      if (s.face.bounce > 0.05) {
        const k = Math.abs(Math.sin(t * TAU * 2.6)) * s.face.bounce
        s.dip += k * 1.1
        s.stretch += (k - 0.5) * 0.018
        s.nod += (k - 0.5) * 5
      }
      if (s.face.tremble > 0.05)
        s.x += (luck(Math.floor(t * 20) + f.seed) - 0.5) * u * 0.9 * s.face.tremble

      // The voice moves the mouth, and a little the head.
      const line = shot.lines.find((l) => l.who === f.name && t >= l.from && t < l.from + l.length)
      if (line) {
        const at = (x) =>
          line.mouth
            ? (line.mouth[Math.floor((x - line.from) * 25)] ?? 'x')
            : 'maesomaexaom'[Math.floor((x - line.from) * 9) % 12]
        s.mouth = at(t)
        const loud = (x) => ({ a: 1, o: 0.8, e: 0.6, s: 0.3, m: 0.2 })[at(x)] ?? 0
        const k = [-0.16, -0.08, 0, 0.08].reduce((n, x) => n + loud(t + x), 0) / 4
        s.nod += (0.4 - k) * 7
        s.headTilt += noise((t - line.from) * 1.3, f.seed + 40) * 3.4
        pose.near[0] += noise(t * 1.5, f.seed + 41) * 5 * clamp(1 - Math.abs(pose.near[0]) / 70)
        pose.far[0] += noise(t * 1.5, f.seed + 42) * 6
      }

      // Loose things stay behind when the body goes, and swing on when it stops.
      let drag = 0
      for (let i = 0; i < 9; i++) {
        const tau = i * 0.055
        const v = (place(t - tau).x - place(t - tau - 0.03).x) / 0.03
        drag += v * Math.exp(-tau * 5.5) * Math.cos(tau * 11)
      }
      s.drag = clamp((drag / 3.4 / f.height) * d * 0.75, -1.1, 1.1)
      s.thing = busy(t)
      return s
    }

    /** When a foot touches the ground, for the sound of steps. */
    const steps = []
    for (const m of moves) {
      if (m.kind === 'air') steps.push({ t: m.t1, loud: 1.8 })
      else if (gaits[m.kind])
        for (let i = 0; i < m.halves; i++) {
          const want = (i + 1 - gaits[m.kind].stance) / m.halves
          let [a, b] = [m.t0, m.t1]
          for (let n = 0; n < 18; n++)
            (place((a + b) / 2).way ?? 1) < want ? (a = (a + b) / 2) : (b = (a + b) / 2)
          if (want > 0) steps.push({ t: a, loud: m.kind === 'run' ? 1.3 : 1 })
        }
    }
    const high = Math.max(
      0,
      ...moments.map((m) => (m.high ?? 0) + (m.kind === 'startle' ? f.height * 0.04 : 0)),
    )
    return { f, state, place, steps, high }
  }

  // ---------------------------------------------------------------- the camera

  /** Reads the shot sizes and gives the view at a time: its middle and its size. */
  function camera(text, shot, width, height) {
    const { start, end, when, note, actors } = shot
    const tall = height > width
    const kinds = { wide: 0, full: 1, medium: 1, close: 1, two: 2, frame: 0 }
    const keys = text
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((step, i) => {
        const words = step.split(/\s+/)
        const t = /^[@+\d.-]/.test(words[0]) ? when(words.shift(), start) : start
        const key = { t: i ? t : -9, kind: words.shift(), names: [], numbers: [], long: 1.1 }
        if (!(key.kind in kinds)) {
          note(
            `camera: "${step}": there is wide, full NAME, medium NAME, close NAME, two NAME NAME and frame X Y WIDTH.`,
          )
          key.kind = 'wide'
        }
        while (words.length) {
          const w = words.shift()
          if (w === 'in') key.long = Number(words.shift())
          else if (w === 'cut') key.long = 0
          else if (w === 'still') key.still = true
          else if (Number.isFinite(Number(w))) key.numbers.push(Number(w))
          else if (shot.has(w)) key.names.push(w)
          else note(`camera: "${w}" in "${step}" is nobody in this shot.`)
        }
        if (key.names.length < kinds[key.kind]) {
          note(`camera: "${step}" needs ${kinds[key.kind] === 2 ? 'two names' : 'a name'}.`)
          key.kind = 'wide'
        }
        return key
      })
    if (!keys.length) keys.push({ t: -9, kind: 'wide', names: [], numbers: [], long: 0 })
    // The camera is slower than the people: it follows the middle of the last and the next moments.
    const spot = (name, t) => {
      const { place, f } = actors[name]
      let x = 0,
        y = 0
      for (let i = -4; i <= 3; i++) {
        const p = place(clamp(t + i * 0.12, start, end))
        x += p.x / 8
        y += p.y / 8
      }
      const s = actors[name].state(clamp(t, start, end))
      const low =
        (s.pose.sit * (f.legs / 100) * f.height - s.seat * s.pose.sit) * 0.8 +
        s.pose.low * f.legs * 0.6 * (f.height / 100)
      return {
        x,
        y: y + Math.max(0, low),
        h: f.height,
        head: (f.head / 100) * f.height * (f.beast ? 1.25 : 1),
        way: s.turn,
        high: actors[name].high,
        crown:
          { stub: 0.1, leaf: 0.16 }[f.horns] ?? { tall: 0.24, point: 0.07, big: 0.06 }[f.ears] ?? 0.02,
      }
    }
    const aim = (key, t) => {
      const people = key.names.map((n) => spot(n, t))
      const fit = (w, h) => Math.min(width / w, height / h)
      if (key.kind === 'frame') {
        const [x = 960, y = -300, w = 1920] = key.numbers
        return [x, y, width / w]
      }
      if (key.kind === 'wide') {
        if (!tall) {
          const h = (1920 * height) / width
          return [people[0]?.x ?? 960, 60 - 0.3 * h, width / 1920]
        }
        const all = (people.length ? people : Object.keys(actors).map((n) => spot(n, t))).filter(
          (p) => p.x > -60 && p.x < 1980,
        )
        const [a, b] = all.length
          ? [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))]
          : [960, 960]
        const w = Math.max(980, b - a + 520),
          h = (w * height) / width
        return [(a + b) / 2, 60 - 0.2 * h, width / w]
      }
      const [p, q] = people
      if (key.kind === 'two') {
        const top = Math.min(p.y - p.h * (1 + p.crown), q.y - q.h * (1 + q.crown)),
          far = Math.abs(p.x - q.x) + Math.max(p.h, q.h) * (tall ? 0.72 : 0.9)
        const small = Math.min(p.h, q.h)
        const low = Math.max(p.y - small * 0.18, q.y - small * 0.18)
        const z = fit(far, (low - top) * (tall ? 1.6 : 1.24)),
          h = height / z
        return [(p.x + q.x) / 2, top + h * (tall ? 0.3 : 0.4) + (h * 0.1 - h * 0.02), z]
      }
      const look = clamp(p.way, -1, 1)
      if (key.kind === 'full') {
        const body = p.h * (1 + p.crown) + p.high
        const z = fit(p.h * 0.95, body * (tall ? 1.6 : 1.32)),
          h = height / z
        return [p.x + look * (width / z) * 0.07, p.y - h * (tall ? 0.24 : 0.35), z]
      }
      if (key.kind === 'medium') {
        const z = fit(p.h * 0.66, p.h * 0.78),
          h = height / z
        return [
          p.x + look * (width / z) * 0.08,
          p.y - p.h * (1 + p.crown * 0.9) + h * (tall ? 0.34 : 0.43),
          z,
        ]
      }
      const z = fit(p.head * 1.75, p.head * (tall ? 2.6 : 1.95)),
        h = height / z
      return [
        p.x + look * (width / z) * 0.09,
        p.y - p.h * (1 + p.crown * 0.3) + p.head * 0.55 + h * (tall ? 0.06 : 0.05),
        z,
      ]
    }
    return (t) => {
      let v
      for (const key of keys) {
        if (t < key.t) break
        const to = aim(key, t)
        // A slow push, so that no shot stands completely still.
        if (!key.still)
          to[2] *= 1 + 0.035 * clamp((t - Math.max(start, key.t)) / Math.max(2.5, end - start))
        const e = v && key.long ? smooth((t - key.t) / key.long) : 1
        v = v
          ? [mix(v[0], to[0], e), mix(v[1], to[1], e), Math.exp(mix(Math.log(v[2]), Math.log(to[2]), e))]
          : to
      }
      return { x: v[0], y: v[1], zoom: v[2] }
    }
  }

  // ---------------------------------------------------------------- the picture

  const people = {},
    shots = {}
  /** How a layer that is far or near moves with the camera. */
  const through = (view, deep, base) => {
    const zoom =
      deep === 1 ? view.zoom : base * (view.zoom / base) ** (deep < 1 ? 0.3 + 0.7 * deep : 1.15)
    const part = deep < 1 ? 0.25 + 0.75 * deep : deep
    return {
      zoom,
      x: 960 + (view.x - 960) * part,
      y: view.y + (-264 - view.y) * (1 - part) * (deep < 1 ? 0.55 : 0),
    }
  }
  const alpha = (color, k) => color.replace(/[\d.]+\)$/, (n) => (parseFloat(n) * k).toFixed(3) + ')')

  function stage(section, plan, { width, height, problems }) {
    const id = section.id,
      { when, timed, says, sounds } = window.reel
    const { from: start, to: end } = timed.get(section)
    const note = (text) => problems.push(`${id}: ${text}`)
    let mood = lights[plan.light ?? 'day']
    if (!mood) {
      note(`there is no light "${plan.light}". There are: ${list(lights)}.`)
      mood = lights.day
    }
    if (!sets[plan.set ?? 'plain']) note(`there is no set "${plan.set}". There are: ${list(sets)}.`)
    if (plan.colors) mood = { ...mood, ...plan.colors }
    const names = Object.keys(plan).filter((k) => people[k])
    for (const k of Object.keys(plan))
      if (
        !people[k] &&
        !['set', 'light', 'camera', 'props', 'weather', 'colors', 'steps', 'seed', 'free'].includes(k)
      )
        note(`"${k}" is not in cast.people. There are: ${list(people)}.`)
    const actors = {}
    const shot = {
      start,
      end,
      when,
      note,
      mood,
      actors,
      lines: says.filter((x) => x.who && x.from < end && x.from + x.length > start),
      has: (n) => names.includes(n),
      where: (n, t) => ({ ...actors[n].place(t), height: people[n].height }),
      nearest: (n) =>
        names
          .filter((m) => m !== n)
          .sort(
            (a, b) =>
              Math.abs(actors[a].place(start).x - actors[n].place(start).x) -
              Math.abs(actors[b].place(start).x - actors[n].place(start).x),
          )[0],
    }
    // Everybody has a place before anybody looks at somebody.
    for (const n of names)
      actors[n] = { place: () => ({ x: Number(plan[n].match(/\bat (-?[\d.]+)/)?.[1] ?? 960), y: 60 }) }
    for (const n of names) actors[n] = actor(people[n], plan[n], shot)
    for (const line of shot.lines) if (people[line.who] && !shot.has(line.who)) line.away = true
    if (plan.steps !== false)
      for (const n of names)
        for (const s of actors[n].steps)
          if (s.t > start && s.t < end) sounds.push({ kind: 'step', from: s.t, volume: 0.16 * s.loud })
    const view = camera(plan.camera ?? 'wide', shot, width, height)
    const base = Math.max(width / 1920, height / 1920)

    const canvas = canvasLike(width, height),
      g = canvas.getContext('2d')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    section.prepend(canvas)

    // Things that stand around.
    const things = (plan.props ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .flatMap((text) => {
        const [name, x, y, ...rest] = text.split(/\s+/)
        if (!props[name]) {
          note(`there is no thing "${name}". There are: ${list(props)}.`)
          return []
        }
        const size = rest[0] === 'size' ? Number(rest[1]) : y === 'size' ? Number(rest[0]) : 1
        return [
          {
            ...props[name],
            name,
            x: Number(x ?? 960),
            y: Number.isFinite(Number(y)) ? Number(y) : 40,
            size,
          },
        ]
      })

    // Each layer is painted once, only as large as the camera ever sees it.
    const seen = Array.from({ length: 24 }, (_, i) => view(mix(start, end - 0.01, i / 23)))
    const layers = [],
      glows = []
    let n = 0
    const floor = plan.seed ?? [...(plan.set ?? '')].reduce((a, c) => a + c.charCodeAt(0), 3)
    const paintLayer = (deep, paint) => {
      const seed = floor + ++n
      let [x0, y0, x1, y1, zoom, least] = [1e9, 1e9, -1e9, -1e9, 0, 1e9]
      for (const v of seen) {
        const p = through(v, deep, base)
        x0 = Math.min(x0, p.x - width / 2 / p.zoom)
        x1 = Math.max(x1, p.x + width / 2 / p.zoom)
        y0 = Math.min(y0, p.y - height / 2 / p.zoom)
        y1 = Math.max(y1, p.y + height / 2 / p.zoom)
        zoom = Math.max(zoom, p.zoom)
        least = Math.min(least, v.zoom)
      }
      // Far and very near things are not sharp when the camera is close to somebody.
      const blur =
        deep === 1
          ? Math.max(0, least / base - 2.2) * 0.8
          : deep < 1
            ? Math.max(0, (least / base - 1.15) * (1.1 - deep) * 5)
            : 2.5 + least * 1.5
      const scale = Math.min(zoom, 2600 / (x1 - x0), 2600 / (y1 - y0)) * (blur > 5 ? 0.5 : 1)
      const pad = 6 / scale + blur * 2
      ;[x0, y0, x1, y1] = [x0 - pad, y0 - pad, x1 + pad, y1 + pad]
      const sheet = canvasLike(Math.ceil((x1 - x0) * scale), Math.ceil((y1 - y0) * scale)),
        c = sheet.getContext('2d')
      c.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale)
      ctx = c
      boil = 0
      line = 2.4
      count = seed * 1000
      const b = painter(c, mood, deep, seed)
      b.glows = []
      paint(b)
      if (deep <= 1) for (const [x, y, r] of b.glows) glows.push({ x, y, r, deep })
      // Every layer has the streaks of the brush.
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.globalCompositeOperation = 'source-atop'
      c.save()
      c.rotate(0.46)
      c.scale(scale * 2.3, scale * 1.5)
      c.globalAlpha = 0.24 + deep * 0.2
      c.fillStyle = c.createPattern(streaks, 'repeat')
      c.fillRect(-sheet.width, -sheet.width, (sheet.width * 4) / scale, (sheet.width * 4) / scale)
      c.restore()
      let image = sheet
      if (blur > 0.4) {
        image = canvasLike(sheet.width, sheet.height)
        const soft = image.getContext('2d')
        soft.filter = `blur(${(blur * scale).toFixed(1)}px)`
        soft.drawImage(sheet, 0, 0)
      }
      layers.push({ deep, image, x0, y0, scale })
    }
    ;(sets[plan.set ?? 'plain'] ?? sets.plain)({ layer: paintLayer, mood })

    const sky = canvasLike(width, height)
    {
      const c = sky.getContext('2d'),
        fall = c.createLinearGradient(0, 0, 0, height * 0.86)
      mood.sky.forEach((color, i) => fall.addColorStop(i / (mood.sky.length - 1), color))
      c.fillStyle = fall
      c.fillRect(0, 0, width, height)
      c.save()
      c.rotate(0.48)
      c.scale(3.4, 2.2)
      c.globalAlpha = 0.26
      c.fillStyle = c.createPattern(streaks, 'repeat')
      c.fillRect(-width, -height, width * 3, height * 3)
      c.restore()
    }
    const outside = plan.set !== 'room'
    const cloudSheet = canvasLike(900, 260)
    {
      ctx = cloudSheet.getContext('2d')
      count = 4000
      line = 2.4
      const b = painter(ctx, mood, 1, 5)
      b.cloud(250, 190, 200)
      b.cloud(420, 200, 130)
      b.cloud(720, 170, 120)
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = ctx.createPattern(streaks, 'repeat')
      ctx.fillRect(0, 0, 900, 260)
    }
    // Dark corners and the tooth of the paper, ready to be laid over the picture.
    const corner = g.createRadialGradient(
      width / 2,
      height * 0.46,
      Math.min(width, height) * 0.42,
      width / 2,
      height / 2,
      Math.hypot(width, height) * 0.58,
    )
    corner.addColorStop(0, 'rgba(0,0,0,0)')
    corner.addColorStop(1, mood.edge)
    const papers = [0, 1, 2, 3].map((i) => {
      const sheet = canvasLike(width, height),
        c = sheet.getContext('2d')
      c.fillStyle = corner
      c.fillRect(0, 0, width, height)
      c.globalAlpha = 0.42
      c.translate(-luck(i) * 200, -luck(i + 0.5) * 200)
      c.fillStyle = c.createPattern(specks, 'repeat')
      c.fillRect(0, 0, width + 256, height + 256)
      return sheet
    })
    const wash =
      mood.much > 0.1
        ? alpha('rgba(' + parse(mood.tint).join(',') + ',1)', mood.stars ? 0.3 : mood.much * 0.5)
        : null
    const weather = plan.weather ?? mood.falls
    if (weather && !['rain', 'snow', 'leaves', 'fireflies', 'dust', 'none'].includes(weather))
      note(`weather is rain, snow, leaves, fireflies, dust or none, not "${weather}".`)

    /** Draws things that fall or float. Each one has its own way, and all of them follow the time. */
    function fall(t, near, v) {
      const many = { rain: 190, snow: 150, leaves: 16, fireflies: 34, dust: 60 }[weather] ?? 0
      for (let i = near ? 0 : 1; i < (near && weather === 'fireflies' ? 8 : many); i += 2) {
        const [a, b, c, e] = [luck(i), luck(i + 0.31), luck(i + 0.62), luck(i + 0.87)]
        const size = near ? 1.4 : 0.75
        const k = (v.zoom / base) ** 0.5 * base
        if (weather === 'rain') {
          const y = ((b + t * (1.5 + c * 0.5) * size) % 1) * (height + 160) - 80,
            x = ((a + 1 - ((y / height) * 0.09 + 0)) % 1) * width
          g.strokeStyle = `rgba(226,238,242,${0.16 + c * 0.26})`
          g.lineWidth = 1.7 * k * size
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x - 5 * k * size, y + (38 + c * 30) * k * size)
          g.stroke()
        } else if (weather === 'snow') {
          const y = ((b + t * (0.07 + c * 0.05) * size) % 1) * (height + 40) - 20,
            x = ((((a + t * 0.012 + Math.sin(t * (0.6 + e) + i) * 0.012) % 1) + 1) % 1) * width
          g.fillStyle = `rgba(255,255,255,${0.5 + c * 0.45})`
          g.beginPath()
          g.arc(x, y, (2 + c * 3.4) * k * size, 0, TAU)
          g.fill()
        } else if (weather === 'leaves') {
          const y = ((b + t * (0.06 + c * 0.05)) % 1) * (height + 80) - 40,
            x = ((((a + t * 0.03 + Math.sin(t * (1 + e) + i) * 0.03) % 1) + 1) % 1) * width
          ctx = g
          g.save()
          g.translate(x, y)
          g.rotate(Math.sin(t * (1.2 + e) + i) * 1.1 + a * 6)
          g.scale(k * size * (0.6 + c * 0.6), k * size * (0.35 + Math.abs(Math.sin(t * 1.7 + i)) * 0.6))
          count = i * 9
          shape(
            [
              [-15, 0],
              [0, -8],
              [17, 0],
              [0, 8],
            ],
            ['#d9793a', '#c4523a', '#dda545'][i % 3],
          )
          g.restore()
        } else {
          const fly = weather === 'fireflies'
          const x = (a + Math.sin(t * (0.18 + c * 0.2) + i) * 0.05) * width,
            y = (0.2 + b * 0.66 + Math.sin(t * (0.23 + e * 0.2) + i * 2) * 0.05) * height
          const glow = fly
            ? Math.max(0, Math.sin(t * (1.1 + c) + i)) ** 2
            : 0.3 + 0.3 * Math.sin(t * 0.6 + i)
          const r = (fly ? 17 : 5) * k * (0.6 + c)
          const light = g.createRadialGradient(x, y, 0, x, y, r)
          light.addColorStop(0, fly ? `rgba(246,255,170,${glow})` : `rgba(255,240,205,${glow * 0.8})`)
          light.addColorStop(
            fly ? 0.18 : 0.3,
            fly ? `rgba(226,246,120,${glow * 0.7})` : `rgba(255,240,205,${glow * 0.4})`,
          )
          light.addColorStop(1, 'rgba(226,246,120,0)')
          g.fillStyle = light
          g.fillRect(x - r, y - r, r * 2, r * 2)
        }
      }
    }
    const shine = (x, y, r, k, color = '255,190,96') => {
      const light = g.createRadialGradient(x, y, 0, x, y, r)
      light.addColorStop(0, `rgba(${color},${0.62 * k})`)
      light.addColorStop(0.25, `rgba(${color},${0.27 * k})`)
      light.addColorStop(1, `rgba(${color},0)`)
      g.fillStyle = light
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }

    return (t) => {
      const v = view(t)
      const into = (deep) => {
        const p = through(v, deep, base)
        return {
          ...p,
          sx: (x) => (x - p.x) * p.zoom + width / 2,
          sy: (y) => (y - p.y) * p.zoom + height / 2,
        }
      }
      boil = Math.floor(t * 10)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.drawImage(sky, 0, 0)
      if (outside) {
        const far = into(0.06)
        if (mood.stars && v.zoom < base * 1.7)
          for (let i = 0; i < 90; i++) {
            const x = luck(i) * width,
              y = luck(i + 0.5) * height * 0.62,
              r = (0.8 + luck(i + 0.2) * 1.7) * base
            g.fillStyle = `rgba(255,248,220,${0.35 + 0.45 * Math.sin(t * (0.8 + luck(i + 0.7) * 2) + i) ** 2})`
            g.fillRect(x - r, y - r, r * 2, r * 2)
          }
        if (mood.sun) {
          const x = width * (mood.side > 0 ? 0.88 : 0.13) + (960 - v.x) * 0.05,
            y = far.sy(mood.stars ? -690 : plan.light === 'evening' ? -300 : -640),
            r = 58 * far.zoom
          shine(x, y, r * 7, 0.75, parse(mood.sun).join(','))
          ctx = g
          count = 77
          line = 2.4 * base
          shape(oval(x, y, r, r, 0, 16), mood.sun, { edge: 0 })
        }
        if (!mood.stars)
          for (const [k, y, size, a] of [
            [0, -700, 0.9, 0.9],
            [1, -560, 0.62, 0.7],
            [2, -820, 0.7, 0.6],
          ]) {
            const w = 900 * size * far.zoom,
              x = (((k * 0.41 + 0.1) * width * 1.4 + t * 7 * size * base) % (width + w)) - w * 0.8
            g.globalAlpha = a * 0.8
            g.drawImage(cloudSheet, x, far.sy(y), w, 260 * size * far.zoom)
          }
        g.globalAlpha = 1
      }
      const lay = (l) => {
        const p = into(l.deep)
        g.drawImage(
          l.image,
          p.sx(l.x0),
          p.sy(l.y0),
          (l.image.width / l.scale) * p.zoom,
          (l.image.height / l.scale) * p.zoom,
        )
      }
      for (const l of layers) if (l.deep <= 1) lay(l)
      if (weather) fall(t, false, v)

      // Everybody and everything on the ground, from back to front.
      const now = names.map((n) => ({ n, f: people[n], s: actors[n].state(t) }))
      const world = into(1)
      const lamps = [
        ...things
          .filter((x) => x.glow)
          .map((x) => ({ x: x.x + x.at[0] * x.size, y: x.y + x.at[1] * x.size, r: x.glow * x.size })),
        ...glows.filter((x) => x.deep === 1),
      ]
      for (const { f, s } of now)
        if (props[s.thing]?.glow)
          lamps.push({
            own: s,
            x: s.x + Math.sign(s.turn || 1) * f.height * 0.32,
            y: s.y - f.height * 0.42,
            r: props[s.thing].glow,
          })
      const items = [
        ...now.map((p) => ({ y: actors[p.n].place(t).y, draw: () => drawPerson(p) })),
        ...things.map((x) => ({ y: x.y, draw: () => drawThing(x) })),
      ].sort((a, b) => a.y - b.y)
      const shadow = (x, y, w, k) => {
        g.save()
        g.translate(world.sx(x - mood.side * w * 0.16), world.sy(y + 3))
        g.scale(1, 0.17)
        const r = w * world.zoom,
          soft = g.createRadialGradient(0, 0, r * 0.12, 0, 0, r)
        soft.addColorStop(0, `rgba(28,16,52,${0.5 * k})`)
        soft.addColorStop(0.55, `rgba(28,16,52,${0.3 * k})`)
        soft.addColorStop(1, 'rgba(28,16,52,0)')
        g.fillStyle = soft
        g.fillRect(-r, -r, r * 2, r * 2)
        g.restore()
      }
      for (const { n, f, s } of now) {
        const p = actors[n].place(t),
          up = clamp((p.y - s.y) / f.height, 0, 0.6)
        shadow(
          p.x,
          p.y,
          f.height *
            (f.wide / 100) *
            (f.top === 'coat' || f.top === 'dress' ? 2.4 : 2.1) *
            (1 - up * 0.7),
          1 - up,
        )
      }
      for (const x of things)
        if (!['door', 'tree'].includes(x.name))
          shadow(x.x, x.y, 90 * x.size * (x.name === 'bench' || x.name === 'table' ? 1.9 : 1), 0.8)
      function drawThing(x) {
        ctx = g
        g.save()
        g.setTransform(world.zoom * x.size, 0, 0, world.zoom * x.size, world.sx(x.x), world.sy(x.y))
        line = 2.4
        count = Math.round(x.x) * 3 + 11
        x.draw(painter(g, mood, 1, Math.round(x.x) % 97), t)
        g.restore()
      }
      function drawPerson({ f, s }) {
        let own = { ...mood, wash }
        const lamp = lamps
          .map((l) => ({
            ...l,
            k: clamp(1 - Math.hypot(l.x - s.x, (l.y - s.y + f.height * 0.5) * 0.6) / (l.r * 1.25)),
          }))
          .sort((a, b) => b.k - a.k)[0]
        if (lamp?.k > 0.05 && (mood.dark || mood.much > 0.15)) {
          const k = lamp.k
          own = {
            ...own,
            side: Math.sign(lamp.x - s.x) || 1,
            light: `rgba(255,186,92,${(0.62 * k ** 0.6).toFixed(3)})`,
            rim: `rgba(255,222,150,${(0.4 + 0.6 * k).toFixed(3)})`,
            wash: wash && alpha(wash, 1 - k * 0.7),
          }
        }
        s.light = own.side
        if (s.thing) {
          const thing = props[s.thing]
          s.holds = (point, at, u) => {
            ctx.save()
            const [x, y] = at(...point)
            s.lamp = [x, y + (thing.at?.[1] ?? 0) * (u / 5.2) * 0.6]
            ctx.translate(x, y)
            ctx.scale((u / 5.2) * (thing.size ?? 1), (u / 5.2) * (thing.size ?? 1))
            const keep = [line, count]
            line = 2.4
            count = 7000
            thing.draw(painter(ctx, { ...mood, much: 0 }, 1, 3), t)
            ;[line, count] = keep
            ctx.restore()
          }
        }
        const where = place(g, f, s, v, own)
        if (where) {
          // The check wants to know where everybody is in the picture.
          const px = ([x, y]) => [world.sx(x), world.sy(y)]
          shown.push({
            name: f.name,
            head: [...px(where.head), where.R * v.zoom],
            hands: where.hands.map(px),
            top: world.sy(s.y - f.height * (1 + (f.horns === 'stub' ? 0.1 : 0))),
            wide: f.height * (f.wide / 100) * v.zoom,
            foot: world.sy(s.y),
            free: !!plan.free,
          })
        }
      }
      const shown = (window.reel.cast = [])
      for (const x of items) x.draw()

      if (weather) fall(t, true, v)
      for (const l of layers) if (l.deep > 1) lay(l)
      // Lamps, fires and windows give light to everything around them.
      if (mood.dark || mood.much > 0.15 || things.some((x) => x.name === 'fire')) {
        g.globalCompositeOperation = 'screen'
        for (const l of glows.filter((x) => x.deep < 1)) {
          const p = into(l.deep)
          shine(p.sx(l.x), p.sy(l.y), l.r * p.zoom, 0.5)
        }
        for (const l of lamps) {
          if (l.own?.lamp) [l.x, l.y] = l.own.lamp
          shine(
            world.sx(l.x),
            world.sy(l.y),
            l.r * world.zoom * (v.zoom / base) ** -0.45,
            (0.9 + noise(t * 5, 3) * 0.06) * (v.zoom / base) ** -0.25,
          )
        }
        g.globalCompositeOperation = 'source-over'
      }
      if (plan.light === 'morning' || plan.light === 'evening') {
        // Beams of low light across the picture.
        g.save()
        g.globalCompositeOperation = 'screen'
        g.translate(mood.side > 0 ? width : 0, 0)
        g.scale(mood.side, 1)
        for (let i = 0; i < 4; i++) {
          const x = -width * (0.05 + i * 0.2) + (v.x - 960) * -0.04 * mood.side,
            w = width * (0.05 + luck(i + 3) * 0.06),
            a = 0.1 + 0.035 * Math.sin(t * 0.5 + i * 2)
          const beam = g.createLinearGradient(0, 0, 0, height * 0.85)
          beam.addColorStop(0, `rgba(255,222,150,${a})`)
          beam.addColorStop(1, 'rgba(255,222,150,0)')
          g.fillStyle = beam
          g.beginPath()
          g.moveTo(x, -10)
          g.lineTo(x + w, -10)
          g.lineTo(x + w * 1.7 - width * 0.34, height * 0.86)
          g.lineTo(x - width * 0.38, height * 0.86)
          g.fill()
        }
        g.restore()
      }
      g.drawImage(papers[boil % 4], 0, 0)
    }
  }

  ;(window.pieces ??= []).push((page) => {
    let ready
    return (t) => {
      ready ??= Object.entries(shots).flatMap(([id, plan]) => {
        const section = page.main.querySelector(`:scope > section[id="${id}"]`)
        if (!section) {
          page.problems.push(`cast.shot: the page has no section with the id "${id}".`)
          return []
        }
        const { from, to } = window.reel.timed.get(section)
        let draw
        // The check has to know every mistake, so the first moment of each shot is made at once.
        const make = () => (draw ??= stage(section, plan, page))
        return [{ from, to, make }]
      })
      window.reel.cast = []
      for (const shot of ready) {
        shot.draw ??= shot.make()
        if (t >= shot.from && t < shot.to) shot.draw(t)
      }
    }
  })
  return {
    /** Who plays. */
    people(all) {
      for (const [name, given] of Object.entries(all)) people[name] = figure(name, given)
    },
    /** What happens in one section of the page. */
    shot(id, plan) {
      shots[id] = plan
    },
    /** Things, places and lights of your own. */
    prop: (name, thing) => (props[name] = typeof thing === 'function' ? { draw: thing } : thing),
    set: (name, make) => (sets[name] = make),
    light: (name, more) => (lights[name] = { ...lights.day, ...more }),
    pose: (name, more) => (poses[name] = { ...poses.stand, ...more }),
    names: { poses, feelings, kinds, sets, lights, props, hair: hairStyles, gaits },
  }
})()
