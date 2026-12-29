/*
 * The signal part: waves, filters, rooms, tape, compressor, limiter. Plain JavaScript on arrays of
 * numbers, so a sound is the same on every computer. A stereo sound is a pair [left, right].
 */
export const rate = 48000
export const clamp = (x, low, high) => (x < low ? low : x > high ? high : x)
export const mix = (a, b, part) => a + (b - a) * part
export const gain = (db) => 10 ** (db / 20)
export const db = (x) => 20 * Math.log10(Math.max(1e-9, x))
export const hertz = (key) => 440 * 2 ** ((key - 69) / 12)
export const pair = (n) => [new Float32Array(n), new Float32Array(n)]
const TAU = 2 * Math.PI

/** Random numbers from 0 to 1 that are the same in every run. The seed may be text. */
export function random(seed) {
  let a = 1779033703
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 3432918353)
  a = (a ^ (a >>> 15)) | 0
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** Around zero, most of the time within one `size`. */
  next.near = (size = 1) => (next() + next() + next() - 1.5) * 1.3 * size
  next.between = (low, high) => low + next() * (high - low)
  next.pick = (list) => list[Math.floor(next() * list.length)]
  return next
}

// ---------------------------------------------------------------- Fourier

const plans = new Map()
function plan(n) {
  if (plans.has(n)) return plans.get(n)
  const cos = new Float64Array(n / 2),
    sin = new Float64Array(n / 2),
    turn = new Uint32Array(n)
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((TAU * i) / n)
    sin[i] = Math.sin((TAU * i) / n)
  }
  const bits = Math.log2(n)
  for (let i = 0; i < n; i++) turn[i] = (turn[i >> 1] >> 1) | ((i & 1) << (bits - 1))
  const made = { cos, sin, turn }
  plans.set(n, made)
  return made
}
/** In place. The length is a power of two. `back` gives the inverse. */
export function fft(re, im, back = false) {
  const n = re.length,
    { cos, sin, turn } = plan(n)
  for (let i = 0; i < n; i++) {
    const j = turn[i]
    if (j > i) {
      const a = re[i],
        b = im[i]
      re[i] = re[j]
      im[i] = im[j]
      re[j] = a
      im[j] = b
    }
  }
  const sign = back ? 1 : -1
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2,
      step = n / size
    for (let i = 0; i < n; i += size)
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const c = cos[w],
          s = sin[w] * sign,
          p = i + k,
          q = p + half
        const x = re[q] * c - im[q] * s,
          y = re[q] * s + im[q] * c
        re[q] = re[p] - x
        im[q] = im[p] - y
        re[p] += x
        im[p] += y
      }
  }
  if (back)
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
}

/** Left through the left response and right through the right one. The result is longer by the tail. */
export function convolve([left, right], [hl, hr]) {
  const tail = hl.length,
    n = 2 ** Math.ceil(Math.log2(Math.max(4096, tail * 2.6))),
    step = n - tail
  const out = pair(left.length + tail)
  const spectrum = (h) => {
    const re = new Float64Array(n),
      im = new Float64Array(n)
    re.set(h)
    fft(re, im)
    return [re, im]
  }
  const [ar, ai] = spectrum(hl),
    [br, bi] = spectrum(hr)
  const re = new Float64Array(n),
    im = new Float64Array(n),
    xr = new Float64Array(n),
    xi = new Float64Array(n)
  for (let at = 0; at < left.length; at += step) {
    re.fill(0)
    im.fill(0)
    re.set(left.subarray(at, at + step))
    im.set(right.subarray(at, at + step))
    fft(re, im)
    // Both sides travel in one transform and are taken apart here.
    for (let k = 0; k < n; k++) {
      const j = (n - k) & (n - 1)
      const lr = (re[k] + re[j]) / 2,
        li = (im[k] - im[j]) / 2,
        rr = (im[k] + im[j]) / 2,
        ri = (re[j] - re[k]) / 2
      const pr = lr * ar[k] - li * ai[k],
        pi = lr * ai[k] + li * ar[k],
        qr = rr * br[k] - ri * bi[k],
        qi = rr * bi[k] + ri * br[k]
      xr[k] = pr - qi
      xi[k] = pi + qr
    }
    fft(xr, xi, true)
    const end = Math.min(n, out[0].length - at)
    for (let i = 0; i < end; i++) {
      out[0][at + i] += xr[i]
      out[1][at + i] += xi[i]
    }
  }
  return out
}

// ---------------------------------------------------------------- waves

const SIZE = 4096
const shapes = {
  saw: (n) => (2 / (Math.PI * n)) * (n % 2 ? 1 : -1),
  square: (n) => (n % 2 ? 4 / (Math.PI * n) : 0),
  triangle: (n) => (n % 2 ? (8 / (Math.PI * n) ** 2) * (n % 4 === 1 ? 1 : -1) : 0),
  organ: (n) => ({ 1: 0.5, 2: 0.42, 3: 0.3, 4: 0.2, 6: 0.12, 8: 0.1 })[n] ?? 0,
  reed: (n) => (n % 2 ? 0.62 : 0.16) / n ** 1.25,
}
const tables = new Map()
/** One period for each third of an octave, so that no overtone folds back from above 21 kHz. */
export function wave(name) {
  if (tables.has(name)) return tables.get(name)
  let part = shapes[name]
  const pulse = /^pulse(\d+(?:\.\d+)?)$/.exec(name)
  if (pulse) {
    const wide = Number(pulse[1]) / 100
    part = (n) => (4 / (Math.PI * n)) * Math.sin(Math.PI * n * wide)
  }
  let steps
  if (name === 'steps') {
    // The triangle of old consoles has 16 steps in each direction. They give it its bite.
    const re = new Float64Array(SIZE),
      im = new Float64Array(SIZE)
    for (let i = 0; i < SIZE; i++) {
      const k = Math.floor((i / SIZE) * 32)
      re[i] = ((k < 16 ? 15 - k : k - 16) / 7.5 - 1) * 1
    }
    fft(re, im)
    steps = (n) => [(2 * re[n]) / SIZE, (-2 * im[n]) / SIZE]
  }
  if (!part && !steps) throw Error(`There is no wave called "${name}".`)
  const list = []
  for (let k = 0; k < 32; k++) {
    const top = Math.max(1, Math.floor(1400 / 2 ** (k / 3))),
      re = new Float64Array(SIZE),
      im = new Float64Array(SIZE)
    for (let n = 1; n <= Math.min(top, SIZE / 2 - 1); n++) {
      const [c, s] = steps ? steps(n) : pulse ? [part(n), 0] : [0, part(n)]
      re[n] += c / 2
      re[SIZE - n] += c / 2
      im[n] -= s / 2
      im[SIZE - n] += s / 2
    }
    fft(re, im, true)
    const out = new Float32Array(SIZE + 1)
    for (let i = 0; i < SIZE; i++) out[i] = re[i] * SIZE
    out[SIZE] = out[0]
    list.push(out)
  }
  /** The table for a step of `inc` periods in one sample. */
  const pick = (inc) => list[clamp(Math.ceil(3 * Math.log2(Math.max(1e-9, inc) * (1400 / 0.44))), 0, 31)]
  tables.set(name, pick)
  return pick
}
const round = (() => {
  const t = new Float64Array(SIZE + 1)
  for (let i = 0; i <= SIZE; i++) t[i] = Math.sin((TAU * i) / SIZE)
  return t
})()
/** A sine that counts in turns and not in radians. Much quicker than Math.sin, and just as clean. */
export function sine(turns) {
  const x = (turns - Math.floor(turns)) * SIZE,
    i = x | 0
  return round[i] + (round[i + 1] - round[i]) * (x - i)
}
export function at(table, phase) {
  const x = (phase - Math.floor(phase)) * SIZE,
    i = x | 0
  return table[i] + (table[i + 1] - table[i]) * (x - i)
}

/**
 * A value that moves: a number, [from, to], a list of [part, value] with parts from 0 to 1, or a
 * function of the part and the seconds. Frequencies move evenly for the ear with `even`.
 */
export function path(p, even = false) {
  if (p === undefined || p === null) return undefined
  if (typeof p === 'number') return () => p
  if (typeof p === 'function') return p
  if (!Array.isArray(p) || !p.length)
    throw Error('A moving value looks like 200, [200, 900] or [[0, 200], [1, 900]].')
  const points = Array.isArray(p[0]) ? p : p.map((v, i) => [p.length > 1 ? i / (p.length - 1) : 0, v])
  if (points.some((q) => !q.every(Number.isFinite)))
    throw Error('A moving value holds something that is no number: ' + JSON.stringify(p))
  const log = even && points.every(([, v]) => v > 0)
  let k = 0
  return (part) => {
    if (part < points[k][0]) k = 0
    while (k < points.length - 1 && part >= points[k + 1][0]) k++
    const [a, x] = points[k]
    if (part <= a || k === points.length - 1) return x
    const [b, y] = points[k + 1],
      u = (part - a) / (b - a)
    return log ? x * (y / x) ** u : x + (y - x) * u
  }
}

/** White, pink or brown noise with a level near 1. */
export function noise(kind, rnd) {
  if (kind === 'pink') {
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      e = 0,
      f = 0,
      g = 0
    return () => {
      const w = rnd() * 2 - 1
      a = 0.99886 * a + w * 0.0555179
      b = 0.99332 * b + w * 0.0750759
      c = 0.969 * c + w * 0.153852
      d = 0.8665 * d + w * 0.3104856
      e = 0.55 * e + w * 0.5329522
      f = -0.7616 * f - w * 0.016898
      const out = a + b + c + d + e + f + g + w * 0.5362
      g = w * 0.115926
      return out * 0.2
    }
  }
  if (kind === 'brown') {
    let last = 0
    return () => (last = (last + (rnd() * 2 - 1) * 0.06) * 0.996) * 2.2
  }
  return () => rnd() * 2 - 1
}

// ---------------------------------------------------------------- filters

/** A filter whose pitch may move with every sample. `low`, `band` and `high` hold its outputs. */
export class Filter {
  a = 0
  b = 0
  low = 0
  band = 0
  high = 0
  set(hz, q = 0.707) {
    const g = Math.tan((Math.PI * clamp(hz, 8, rate * 0.46)) / rate)
    this.k = 1 / q
    this.g = g
    this.d = 1 / (1 + g * (g + this.k))
    return this
  }
  run(x) {
    const v3 = x - this.b,
      v1 = this.d * (this.a + this.g * v3),
      v2 = this.b + this.g * v1
    this.a = 2 * v1 - this.a
    this.b = 2 * v2 - this.b
    this.low = v2
    this.band = v1 * this.k
    this.high = x - this.k * v1 - v2
    return v2
  }
}
/** Fixed filters for whole sounds: low, high, peak, lowshelf, highshelf. */
export function biquad(kind, hz, q = 0.707, boost = 0) {
  const w = (TAU * clamp(hz, 5, rate * 0.49)) / rate,
    c = Math.cos(w),
    s = Math.sin(w) / (2 * q),
    A = 10 ** (boost / 40),
    r = 2 * Math.sqrt(A) * s
  const [b0, b1, b2, a0, a1, a2] = {
    low: () => [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + s, -2 * c, 1 - s],
    high: () => [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + s, -2 * c, 1 - s],
    band: () => [s, 0, -s, 1 + s, -2 * c, 1 - s],
    peak: () => [1 + s * A, -2 * c, 1 - s * A, 1 + s / A, -2 * c, 1 - s / A],
    lowshelf: () => [
      A * (A + 1 - (A - 1) * c + r),
      2 * A * (A - 1 - (A + 1) * c),
      A * (A + 1 - (A - 1) * c - r),
      A + 1 + (A - 1) * c + r,
      -2 * (A - 1 + (A + 1) * c),
      A + 1 + (A - 1) * c - r,
    ],
    highshelf: () => [
      A * (A + 1 + (A - 1) * c + r),
      -2 * A * (A - 1 + (A + 1) * c),
      A * (A + 1 + (A - 1) * c - r),
      A + 1 - (A - 1) * c + r,
      2 * (A - 1 - (A + 1) * c),
      A + 1 - (A - 1) * c - r,
    ],
  }[kind]()
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}
/** Runs a fixed filter over a sound, in place. */
export function filtered(x, [b0, b1, b2, a1, a2]) {
  let s = 0,
    t = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i],
      y = b0 * v + s
    s = b1 * v - a1 * y + t
    t = b2 * v - a2 * y
    x[i] = y
  }
  return x
}
export const eq = (sound, ...filter) => (sound.forEach((x) => filtered(x, biquad(...filter))), sound)

// ---------------------------------------------------------------- effects on a whole sound

/**
 * A half-band filter: every second value is zero, apart from the middle one. `side` holds the rest,
 * from the middle outwards.
 */
const side = (() => {
  const reach = 15,
    list = []
  for (let x = 1; x <= reach; x += 2) {
    const window =
      0.42 + 0.5 * Math.cos((Math.PI * x) / (reach + 1)) + 0.08 * Math.cos((TAU * x) / (reach + 1))
    list.push((Math.sin((Math.PI * x) / 2) / (Math.PI * x)) * window)
  }
  const sum = list.reduce((a, b) => a + b, 0)
  return Float64Array.from(list, (v) => (v * 0.25) / sum)
})()
/** Runs `curve` at twice the rate, so that new overtones above 24 kHz do not fold back. */
export function shaped(x, curve) {
  const n = x.length,
    on = new Float64Array(n + 16),
    between = new Float64Array(n + 16),
    out = new Float32Array(n),
    [s0, s1, s2, s3, s4, s5, s6, s7] = side
  // First the values between the samples, then the curve on both, then back to one row.
  const src = new Float64Array(n + 32)
  src.set(x, 16)
  for (let i = -8; i < n + 8; i++) {
    const k = i + 16
    on[i + 8] = curve(src[k])
    if (k < 8 || k > n + 23) continue
    between[i + 8] = curve(
      2 *
        (s0 * (src[k] + src[k + 1]) +
          s1 * (src[k - 1] + src[k + 2]) +
          s2 * (src[k - 2] + src[k + 3]) +
          s3 * (src[k - 3] + src[k + 4]) +
          s4 * (src[k - 4] + src[k + 5]) +
          s5 * (src[k - 5] + src[k + 6]) +
          s6 * (src[k - 6] + src[k + 7]) +
          s7 * (src[k - 7] + src[k + 8])),
    )
  }
  for (let i = 0; i < n; i++) {
    const k = i + 8
    out[i] =
      0.5 * on[k] +
      s0 * (between[k] + between[k - 1]) +
      s1 * (between[k + 1] + between[k - 2]) +
      s2 * (between[k + 2] + between[k - 3]) +
      s3 * (between[k + 3] + between[k - 4]) +
      s4 * (between[k + 4] + between[k - 5]) +
      s5 * (between[k + 5] + between[k - 6]) +
      s6 * (between[k + 6] + between[k - 7]) +
      s7 * (between[k + 7] + between[k - 8])
  }
  return out
}
/** Warmth up to clear distortion. 0.2 is warm, 1 is rough. The level stays about the same. */
export function drive(sound, amount) {
  const push = 1 + amount * 7,
    level = 1 / Math.tanh(push * 0.5) / 2,
    lean = amount * 0.12,
    zero = Math.tanh(lean)
  return sound.map((x) => {
    const y = shaped(x, (v) => (Math.tanh(v * push + lean) - zero) * level)
    return filtered(y, biquad('high', 12))
  })
}
/** Fewer steps and a lower rate, like an old console or sampler. */
export function crush(sound, { bits = 8, rate: low = 16000 } = {}) {
  const steps = 2 ** (bits - 1),
    hold = rate / low
  return sound.map((x) => {
    const y = new Float32Array(x.length)
    let next = 0,
      now = 0
    for (let i = 0; i < x.length; i++) {
      if (i >= next) {
        now = Math.round(x[i] * steps) / steps
        next += hold
      }
      y[i] = now
    }
    return y
  })
}
const read = (x, t) => {
  if (t < 0) return 0
  const i = t | 0
  return i + 1 < x.length ? x[i] + (x[i + 1] - x[i]) * (t - i) : 0
}
/** Several slightly late copies whose pitch swims. Makes one voice wide. */
export function chorus(sound, amount = 0.5, { speed = 0.55, depth = 0.0032 } = {}) {
  const wet = amount * 0.72,
    dry = 1 - amount * 0.28
  return sound.map((x, side) => {
    const y = new Float32Array(x.length)
    for (let i = 0; i < x.length; i++) y[i] = dry * x[i]
    for (let v = 0; v < 3; v++)
      for (let i = 0; i < x.length; i++) {
        const swing = sine((speed * (1 + v * 0.23) * i) / rate + v / 3 + side * 0.25)
        y[i] += wet * 0.55 * read(x, i - rate * (0.011 + v * 0.0047 + depth * (1 + swing) * 0.5))
      }
    return y
  })
}
/** Echoes that jump from side to side and get darker. `time` is in seconds. */
export function echo(
  sound,
  { time = 0.375, feedback = 0.4, mix: wet = 0.3, dark = 3200, tail = 0 } = {},
) {
  const n = Math.max(1, Math.round(time * rate)),
    size = sound[0].length + Math.round(tail * rate),
    out = pair(size),
    line = pair(size)
  const lp = [new Filter().set(dark), new Filter().set(dark)],
    hp = [new Filter().set(220), new Filter().set(220)]
  for (let i = 0; i < size; i++) {
    const l = sound[0][i] ?? 0,
      r = sound[1][i] ?? 0,
      a = i >= n ? line[0][i - n] : 0,
      b = i >= n ? line[1][i - n] : 0
    lp[0].run((l + r) * 0.5 + b * feedback)
    lp[1].run(a * (feedback > 0.05 ? 0.92 : 0))
    hp[0].run(lp[0].low)
    hp[1].run(lp[1].low)
    line[0][i] = hp[0].high
    line[1][i] = hp[1].high
    out[0][i] = l + a * wet
    out[1][i] = r + b * wet
  }
  return out
}
/** Moving notches, slow and glassy. */
export function phaser(sound, amount = 0.5, speed = 0.18) {
  return sound.map((x, side) => {
    const y = new Float32Array(x.length),
      z = new Float64Array(6)
    let last = 0,
      c = 0
    for (let i = 0; i < x.length; i++) {
      if (!(i & 15)) {
        const g = Math.tan(
          (Math.PI * 300 * 9 ** (0.5 + 0.5 * sine((speed * i) / rate + side * 0.22))) / rate,
        )
        c = (g - 1) / (g + 1)
      }
      let v = x[i] + last * 0.35
      for (let k = 0; k < 6; k++) {
        const o = c * v + z[k]
        z[k] = v - c * o
        v = o
      }
      last = v
      y[i] = x[i] * (1 - amount * 0.4) + v * amount * 0.6
    }
    return y
  })
}
/** Tape: its speed is never quite steady, loud parts are pressed together, and highs get lost. */
export function tape(sound, amount = 0.4, rnd = random('tape'), length = sound[0].length) {
  // The waves fit a whole number of times into `length`, so a loop stays a loop.
  const seconds = length / rate,
    whole = (hz) => Math.max(1, Math.round(hz * seconds)) / seconds
  const waves = [
    [whole(0.55), 0.0016],
    [whole(0.93), 0.0008],
    [whole(5.8), 0.00006],
    [whole(9.1), 0.000028],
  ].map(([hz, size]) => [hz, size * amount * rate, rnd()])
  const deep = waves.reduce((n, w) => n + w[1], 0) + 2
  const moved = sound.map((x) => {
    const y = new Float32Array(x.length)
    for (let i = 0; i < x.length; i++) {
      const t = i / rate
      let late = deep
      for (const [hz, size, phase] of waves) late += size * sine(hz * t + phase)
      y[i] = read(x, i - late)
    }
    return y
  })
  const warm = drive(moved, amount * 0.22)
  eq(warm, 'low', mix(19000, 8500, amount), 0.62)
  return eq(warm, 'peak', 95, 0.8, amount * 2)
}
/** Holds loud parts back. Both sides move together, so the picture stands still. */
export function compress(
  sound,
  { threshold = -18, ratio = 2.5, attack = 0.012, release = 0.16, key, knee = 6 } = {},
) {
  const [l] = sound,
    [kl, kr = kl] = key ?? sound,
    up = 1 - Math.exp(-1 / (attack * rate)),
    down = 1 - Math.exp(-1 / (release * rate)),
    out = sound.map((x) => new Float32Array(x.length))
  let level = 0,
    power = 0
  for (let i = 0; i < l.length; i++) {
    const x = Math.max(Math.abs(kl[i]), Math.abs(kr[i]))
    power += (x * x - power) * 0.004
    const over = 10 * Math.log10(power + 1e-12) - threshold,
      soft = over < -knee / 2 ? 0 : over > knee / 2 ? over : (over + knee / 2) ** 2 / (2 * knee),
      goal = soft * (1 / ratio - 1)
    level += (goal - level) * (goal < level ? up : down)
    const g = Math.exp(level * 0.1151292546)
    for (let s = 0; s < out.length; s++) out[s][i] = sound[s][i] * g
  }
  return out
}
/** Width of the picture: 0 is one point, 1 leaves it, 1.5 is wider. Lows below 140 Hz stay in the middle. */
export function width([l, r], amount) {
  const side = new Float32Array(l.length)
  for (let i = 0; i < l.length; i++) side[i] = ((l[i] - r[i]) / 2) * amount
  filtered(side, biquad('high', 140, 0.6))
  const out = pair(l.length)
  for (let i = 0; i < l.length; i++) {
    const m = (l[i] + r[i]) / 2
    out[0][i] = m + side[i]
    out[1][i] = m - side[i]
  }
  return out
}

const rooms = new Map()
/**
 * The answer of a room to one clap: first a few clear reflections, then a dense tail that loses its
 * highs first. `decay` is the time in seconds until it is 60 dB down.
 */
export function room({ decay = 1.6, size = 0.5, tone = 0.5, pre } = {}) {
  const name = [decay, size, tone, pre].join()
  if (rooms.has(name)) return rooms.get(name)
  const n = Math.round(rate * Math.min(9, decay * 1.15 + 0.1)),
    start = Math.round(rate * (pre ?? 0.004 + size * 0.022))
  const bands = [90, 180, 360, 720, 1440, 2880, 5760, 11520]
  const out = [0, 1].map((side) => {
    const rnd = random(`room ${name} ${side}`),
      x = new Float32Array(n)
    bands.forEach((hz, b) => {
      // Air and soft walls take the highs. Small rooms have less bass.
      const high = Math.max(0, b - 3) / 4,
        long = decay * (b < 2 ? 0.75 + size * 0.4 : 1) * (1 - high * mix(0.86, 0.5, tone)),
        level = gain((b < 2 ? -5 + size * 4 : 0) - high * mix(15, 5, tone)),
        f = new Filter().set(hz, 0.95),
        rise = rate * (0.006 + size * 0.035)
      const loud = level * Math.sqrt(720 / hz)
      for (let i = start; i < n; i++) {
        const t = (i - start) / rate
        f.run(rnd() + rnd() - 1)
        x[i] += f.band * loud * Math.exp((-6.9078 * t) / long) * (1 - Math.exp(-(i - start) / rise))
      }
    })
    const soft = new Filter().set(mix(3000, 9000, tone)),
      early = new Float32Array(n)
    for (let k = 0; k < 14; k++) {
      const t = 0.0025 + size * 0.055 * ((k + rnd()) / 14) ** 1.25 + 0.001 * side,
        i = Math.round(t * rate)
      if (i < n) early[i] += (rnd() < 0.5 ? -1 : 1) * 0.62 * 0.86 ** k
    }
    let sum = 0
    for (let i = 0; i < n; i++) {
      x[i] = x[i] * 0.16 + soft.run(early[i]) * 0.55
      sum += x[i] * x[i]
    }
    const scale = 1 / Math.sqrt(sum)
    for (let i = 0; i < n; i++) x[i] *= scale * Math.min(1, (n - i) / 2400)
    return x
  })
  rooms.set(name, out)
  return out
}

/** Adds what rings on after `length` to the start, so that the end leads into the beginning. */
export function folded(sound, length) {
  return sound.map((x) => {
    const y = x.slice(0, length)
    for (let i = length; i < x.length; i++) y[i % length] += x[i]
    return y
  })
}

/** Changes the rate of a sound with a windowed sinc. */
export function resample(x, from, to = rate) {
  if (from === to) return Float32Array.from(x)
  const step = from / to,
    cut = Math.min(1, to / from) * 0.95,
    reach = Math.ceil(24 / cut),
    out = new Float32Array(Math.floor(x.length / step))
  const fine = 512,
    table = new Float64Array(reach * fine + 2)
  for (let i = 0; i < table.length; i++) {
    const t = i / fine,
      s = t ? Math.sin(Math.PI * t * cut) / (Math.PI * t) : cut
    table[i] = t < reach ? s * (0.5 + 0.5 * Math.cos((Math.PI * t) / reach)) : 0
  }
  for (let i = 0; i < out.length; i++) {
    const t = i * step,
      from = Math.max(0, Math.ceil(t - reach)),
      last = Math.min(x.length - 1, Math.floor(t + reach))
    let sum = 0
    for (let k = from; k <= last; k++) {
      const d = Math.abs(t - k) * fine,
        j = d | 0
      sum += x[k] * (table[j] + (table[j + 1] - table[j]) * (d - j))
    }
    out[i] = sum
  }
  return out
}

// ---------------------------------------------------------------- level

const peakTaps = (() => {
  // Four points between two samples, for the peaks that a player makes between them.
  const list = []
  for (let p = 0; p < 4; p++) {
    const row = new Float64Array(12)
    for (let k = 0; k < 12; k++) {
      const x = k - 5.5 + (p - 1.5) / 4 + 0.0,
        s = x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1
      row[k] = s * (0.5 + 0.5 * Math.cos((Math.PI * x) / 6.5))
    }
    const sum = row.reduce((a, b) => a + b, 0)
    list.push(row.map((v) => v / sum))
  }
  return list
})()
/** The true peak near every sample. */
export function peaks([l, r], from = 0.18) {
  const out = new Float32Array(l.length)
  for (const x of r ? [l, r] : [l])
    for (let i = 0; i < x.length; i++) {
      let top = Math.abs(x[i])
      // Between quiet samples no loud peak can hide.
      if (top > from && i > 6 && i < x.length - 6)
        for (const row of peakTaps) {
          let sum = 0
          for (let k = 0; k < 12; k++) sum += row[k] * x[i - 5 + k]
          top = Math.max(top, Math.abs(sum))
        }
      if (top > out[i]) out[i] = top
    }
  return out
}
/** Keeps true peaks below `ceiling` dB. It looks 5 ms ahead, so it bends the level and never cuts. */
export function limit(sound, ceiling = -1.2, release = 0.09) {
  const top = gain(ceiling),
    high = peaks(sound, top * 0.62),
    n = high.length,
    w = 240,
    need = new Float32Array(n + w).fill(1)
  for (let i = 0; i < n; i++) if (high[i] > top) need[i] = top / high[i]
  const held = new Float32Array(n + w),
    queue = new Int32Array(n + w)
  let head = 0,
    end = 0
  for (let i = 0; i < n + w; i++) {
    while (end > head && need[queue[end - 1]] >= need[i]) end--
    queue[end++] = i
    if (queue[head] <= i - w) head++
    held[i] = need[queue[head]]
  }
  const back = 1 - Math.exp(-1 / (release * rate))
  let level = 1
  for (let i = 0; i < n + w; i++) held[i] = level = Math.min(held[i], level + (1 - level) * back)
  let sum = w
  const out = sound.map((x) => new Float32Array(x.length))
  let least = 1
  for (let i = 0; i < n + w; i++) {
    sum += held[i] - (i >= w ? held[i - w] : 1)
    const k = i - w + 1
    if (k < 0 || k >= n) continue
    const g = Math.min(1, sum / w)
    if (g < least) least = g
    for (let s = 0; s < out.length; s++) out[s][k] = sound[s][k] * g
  }
  out.deepest = db(least)
  return out
}
/** A sound as the ear weighs it, for loudness. */
export const weighed = (x) => {
  const y = Float64Array.from(x)
  filtered(
    y,
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  )
  return filtered(y, [1, -2, 1, -1.99004745483398, 0.99007225036621])
}
/** Loudness after ITU-R BS.1770 and EBU R 128: whole, range, and a curve with a point every 0.1 s. */
export function loudness(sound) {
  const hop = rate / 10,
    count = Math.max(1, Math.floor(sound[0].length / hop)),
    power = new Float64Array(count)
  for (const x of sound.length > 1 ? sound : [sound[0], sound[0]]) {
    const y = weighed(x)
    for (let i = 0; i < count; i++) {
      let sum = 0
      for (let k = i * hop, end = Math.min(y.length, k + hop); k < end; k++) sum += y[k] * y[k]
      power[i] += sum / hop
    }
  }
  const lu = (p) => -0.691 + 10 * Math.log10(p + 1e-12)
  const over = (n) => {
    const list = []
    for (let i = 0; i + n <= count; i++) {
      let sum = 0
      for (let k = 0; k < n; k++) sum += power[i + k]
      list.push(sum / n)
    }
    return list.length ? list : [power.reduce((a, b) => a + b, 0) / count]
  }
  const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)
  const gated = (list, down) => {
    const loud = list.filter((p) => lu(p) > -70)
    if (!loud.length) return []
    const gate = lu(mean(loud)) - down
    return loud.filter((p) => lu(p) > gate)
  }
  const momentary = over(4),
    short = over(30),
    whole = gated(momentary, 10),
    spread = gated(short, 20)
      .map(lu)
      .sort((a, b) => a - b)
  return {
    whole: whole.length ? lu(mean(whole)) : -70,
    range: spread.length
      ? spread[Math.floor((spread.length - 1) * 0.95)] - spread[Math.floor((spread.length - 1) * 0.1)]
      : 0,
    loudest: Math.max(...momentary.map(lu)),
    momentary: momentary.map(lu),
    short: short.map(lu),
  }
}
