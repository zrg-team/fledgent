/*
 * Instruments made by calculation. Each one gets a note and gives its sound, as one side or as a
 * pair: `hz`, `key` (60 is middle C), `vel` from 0 to 1, `len` in seconds, `open` for brightness
 * around 1, `rnd` for chance with a fixed seed, and the settings of its track.
 */
import {
  Filter,
  at,
  biquad,
  clamp,
  filtered,
  hertz,
  mix,
  noise,
  pair,
  rate,
  sine,
  wave,
} from './dsp.mjs'

const TAU = 2 * Math.PI
const { sin, exp, max, min, tanh, sqrt, round, PI } = Math
const size = (seconds) => max(64, round(seconds * rate))

/** Attack, decay, sustain level and release in seconds, all with the curves of real circuits. */
export function shape(a, d, s, r, len) {
  const level = (t) =>
    t < a ? (1 - exp((-3 * t) / a)) / 0.9502 : s + (1 - s) * exp((-4 * (t - a)) / max(0.001, d))
  const end = level(len)
  return (t) => (t < len ? level(t) : end * max(0, (exp((-5 * (t - len)) / r) - 0.0067) / 0.9933))
}
/** The way from the last note to this one, a slow vibrato, and a small swim. */
function pitch(n, { vibrato = 0, speed = 5.2, wait = 0.28, glide = 0, scoop = 0 } = {}) {
  const from = glide && n.from ? Math.log2(n.from / n.hz) : 0,
    phase = n.rnd(),
    own = 1 + n.rnd.near(0.06)
  return (t) => {
    let up = from * exp((-5 * t) / max(0.001, glide)) - scoop * exp(-t * 22)
    if (vibrato && t > wait)
      up += (vibrato / 1200) * min(1, (t - wait) / 0.45) * sine(speed * own * (t - wait) + phase * 0.1)
    return n.hz * 2 ** up
  }
}

/** A stack of partials that die away. `list` holds [ratio, level, seconds to -60 dB, side]. */
function ringing(n, list, seconds) {
  const out = pair(size(seconds))
  for (const [ratio, level, t60, side = 0] of list) {
    const hz = n.hz * ratio
    if (hz > 19000 || level < 1e-5) continue
    // A spinning pointer is quicker than a sine for each sample.
    const w = (TAU * hz) / rate,
      damp = exp(-6.9078 / (max(0.01, t60) * rate)),
      c = Math.cos(w) * damp,
      s = sin(w) * damp,
      end = min(out[0].length, round(t60 * 1.2 * rate)),
      l = level * sqrt(0.5 * (1 - side)) * 1.414,
      r = level * sqrt(0.5 * (1 + side)) * 1.414
    let x = 0,
      y = 1
    const start = n.rnd() * 0.6
    x = sin(start)
    y = Math.cos(start)
    for (let i = 0; i < end; i++) {
      const nx = x * c + y * s
      y = y * c - x * s
      x = nx
      out[0][i] += x * l
      out[1][i] += x * r
    }
  }
  return out
}
/** Fades the start over a moment and the end after the key goes up. */
function keyed(out, len, release, attack = 0.0015) {
  const from = round(len * rate),
    up = max(1, round(attack * rate)),
    n = out[0].length
  for (const x of out) {
    for (let i = 0; i < min(up, n); i++) x[i] *= i / up
    for (let i = from; i < n; i++) x[i] *= exp((-5 * (i - from)) / (release * rate))
    for (let i = max(0, n - 240); i < n; i++) x[i] *= (n - i) / 240
  }
  return out
}
const mono = (n, fn) => {
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = fn(i / rate, i)
  return x
}
const add = (to, from, level = 1, at = 0) => {
  for (let i = 0; i < from.length && i + at < to.length; i++) to[i + at] += from[i] * level
  return to
}
/** A short knock or breath of filtered noise. */
const puff = (n, seconds, hz, q, fall, rise = 0.001) => {
  const f = new Filter().set(hz, q)
  return mono(size(seconds), (t) => {
    f.run(n.rnd() * 2 - 1)
    return f.band * min(1, t / rise) * exp(-t / fall)
  })
}

// ---------------------------------------------------------------- keys and bells

/** Electric piano: a soft body, and a bell-like tine that comes out when it is played hard. */
function epiano(n) {
  const long = clamp(9 - (n.key - 36) * 0.11, 1.4, 9),
    total = min(n.len + 0.35, long),
    hit = n.vel ** 1.4 * n.open,
    ratio = n.hz * 14 < 15000 ? 14 : n.hz * 7 < 15000 ? 7 : 3,
    tune = 1 + n.rnd.near(0.0004)
  let bark = 0,
    fade = 1,
    warm = 0.045 + 0.2 * hit,
    edge = 0.025,
    ping = 0.016 + 0.1 * hit
  const each = (seconds) => exp(-1 / (seconds * rate)),
    [k1, k2, k3, k4] = [long / 4.6, 0.35 + long * 0.12, 0.83, 0.13].map(each)
  const body = mono(size(total), (t) => {
    const p = n.hz * tune * t
    fade *= k1
    warm *= k2
    edge *= k3
    ping *= k4
    const soft = sine(p + warm * sine(p) + edge * sine(p * 2)),
      tine = sine(p * 1.0008 + ping * sine(p * ratio))
    const x = (soft * 0.78 + tine * 0.32) * fade
    // The pickup sees one half of the swing louder. This gives the growl of loud notes.
    const y = x + hit * 0.24 * x * x
    bark += (y - bark) * 0.0009
    return y - bark
  })
  add(body, puff(n, 0.05, 900, 0.8, 0.008), 0.12 * (0.3 + n.vel))
  return keyed([body, body.slice()], n.len, 0.22, 0.002)
}
/** Piano: up to 44 stiff-string partials, two strings each, a hammer, and a soundboard. */
function piano(n) {
  const { key } = n,
    soft = n.felt ?? 0,
    stiff = exp(0.0926 * key - 13.64) + exp(-0.0847 * key - 5.82),
    top = mix(620, 3600, n.vel ** 1.3) * mix(1, 0.4, soft) * n.open * (1 + (key - 60) * 0.008),
    long = clamp(19 - (key - 21) * 0.21, 1.1, 19),
    list = []
  for (let k = 1; k <= 44; k++) {
    const ratio = k * sqrt(1 + stiff * k * k),
      hz = n.hz * ratio
    if (hz > 15000) break
    const strike = Math.abs(sin((PI * k) / 7.6)) * 0.9 + 0.1,
      level =
        (strike * exp(-hz / top) * (key < 45 && k === 1 ? 0.5 : 1) * (1 + n.rnd.near(0.16))) / k ** 0.35,
      t60 = long / (1 + (hz / 2100) ** 1.15)
    const apart = (0.00022 + n.rnd() * 0.00034) * (key > 40 ? 1 : 0.5),
      side = clamp((key - 62) / 90 + n.rnd.near(0.22), -0.7, 0.7)
    list.push(
      [ratio * (1 - apart), level * 0.62, t60 * 0.55, side],
      [ratio * (1 + apart), level * 0.38, t60 * 1.25, -side * 0.5],
    )
  }
  const sum = list.reduce((a, p) => a + p[1], 0),
    out = ringing(n, list, min(n.len + 0.5, long)),
    even = 1.6 / max(0.4, sum)
  for (const x of out) for (let i = 0; i < x.length; i++) x[i] *= even
  const knock = puff(n, 0.12, mix(240, 420, n.vel), 0.9, 0.018),
    click = puff(n, 0.03, 1900, 0.7, 0.004)
  out.forEach((x) =>
    add(add(x, knock, 0.2 * (0.4 + n.vel) * (1 + soft)), click, 0.06 * n.vel * (1 - soft * 0.7)),
  )
  return keyed(out, n.len, mix(0.16, 0.34, soft), 0.001 + soft * 0.004)
}
/** Bars, plates and tongues: ratio, level, ring time of each part, and how hard the mallet is. */
const bars = {
  vibes: {
    parts: [
      [1, 1, 1],
      [4, 0.26, 0.42],
      [10.2, 0.09, 0.12],
    ],
    long: 5.5,
    knock: 0.05,
    tremolo: 0.34,
  },
  marimba: {
    parts: [
      [1, 1, 1],
      [3.93, 0.32, 0.28],
      [9.4, 0.12, 0.1],
    ],
    long: 1.15,
    knock: 0.3,
  },
  kalimba: {
    parts: [
      [1, 1, 1],
      [2.02, 0.07, 0.5],
      [5.9, 0.2, 0.14],
      [11.6, 0.07, 0.06],
    ],
    long: 1.9,
    knock: 0.22,
  },
  musicbox: {
    parts: [
      [1, 1, 1],
      [2.0, 0.14, 0.7],
      [6.27, 0.24, 0.3],
      [12.1, 0.08, 0.12],
    ],
    long: 2.6,
    knock: 0.08,
  },
  glock: {
    parts: [
      [1, 1, 1],
      [2.756, 0.38, 0.55],
      [5.404, 0.2, 0.3],
      [8.933, 0.09, 0.16],
    ],
    long: 3.0,
    knock: 0.05,
  },
  celesta: {
    parts: [
      [1, 1, 1],
      [2.0, 0.1, 0.6],
      [4.02, 0.24, 0.34],
      [8.1, 0.05, 0.12],
    ],
    long: 2.1,
    knock: 0.12,
  },
  bell: {
    parts: [
      [0.5, 0.35, 1.5],
      [1, 0.8, 1],
      [1.19, 0.42, 0.85],
      [1.5, 0.26, 0.6],
      [2, 0.62, 0.72],
      [2.51, 0.2, 0.42],
      [3.01, 0.22, 0.36],
      [4.1, 0.16, 0.25],
      [5.4, 0.1, 0.18],
    ],
    long: 6.5,
    knock: 0.05,
  },
}
const mallet = (kind) => (n) => {
  const b = bars[kind],
    long = b.long * clamp(2 ** ((66 - n.key) / 22), 0.35, 2.4),
    hard = (0.35 + 0.8 * n.vel) * n.open
  const list = b.parts.flatMap(([ratio, level, part], i) => {
    const l = i ? level * hard : level,
      side = i ? n.rnd.near(0.35) : 0
    return [
      [ratio * 1.0004, l * 0.6, long * part, side],
      [ratio * 0.9996, l * 0.5, long * part * 1.1, -side],
    ]
  })
  const out = ringing(n, list, min(long * 1.2, n.damp ? n.len + 0.4 : 99))
  if (b.tremolo)
    out.forEach((x, s) => {
      for (let i = 0; i < x.length; i++)
        x[i] *= 1 - b.tremolo * (0.5 + 0.5 * sin(TAU * 5.1 * (i / rate) + s * 1.2))
    })
  const knock = puff(n, 0.06, clamp(n.hz * 2.4, 500, 3800), 1.1, 0.006)
  out.forEach((x) => add(x, knock, b.knock * (0.4 + n.vel)))
  return keyed(out, n.damp ? n.len : 99, 0.2, 0.0007)
}

// ---------------------------------------------------------------- strings that are plucked

/**
 * A plucked string after Karplus and Strong: a burst runs around in a loop that is as long as one
 * period, and loses highs in every round. `place` is where the finger is, `soft` how dull it is.
 */
function string(n, { long, soft, place, body = [], tune = 1, burst = 1 }) {
  const hz = n.hz * tune,
    period = rate / hz,
    w = (TAU * hz) / rate,
    keep = 10 ** (-3 / (long * hz)),
    g = clamp(soft, 0, 0.95)
  // The filter in the loop delays as well. That part is taken off, or the note would be flat.
  const lag = Math.atan2(g * sin(w), 1 - g * Math.cos(w)) / w,
    total = period - lag,
    whole = Math.floor(total - 0.4),
    part = total - whole,
    c = (1 - part) / (1 + part)
  const line = new Float64Array(whole),
    f = new Filter().set(mix(900, 9500, n.vel) * n.open * burst, 0.6)
  for (let k = 0; k < whole * 2; k++) {
    f.run(n.rnd() * 2 - 1)
    if (k >= whole) line[k - whole] = f.low
  }
  const dry = line.slice(),
    d = max(1, round(whole * place))
  let middle = 0
  for (let k = 0; k < whole; k++) middle += line[k] = dry[k] - 0.92 * dry[(k - d + whole) % whole]
  let power = 0
  for (let k = 0; k < whole; k++) power += (line[k] -= middle / whole) ** 2
  const even = 0.3 / sqrt(power / whole + 1e-9)
  for (let k = 0; k < whole; k++) line[k] *= even
  let p = 0,
    low = 0,
    x1 = 0,
    y1 = 0
  const out = mono(size(min(n.len + 0.4, long * 1.05)), () => {
    const x = line[p]
    low = (1 - g) * x + g * low
    const y = c * low + x1 - c * y1
    x1 = low
    y1 = y
    line[p] = y * keep
    p = p + 1 === whole ? 0 : p + 1
    return x
  })
  for (const [f0, q, boost] of body) filtered(out, biquad('peak', f0, q, boost))
  return out
}
const woods = {
  nylon: {
    long: 3.6,
    soft: 0.42,
    place: 0.19,
    body: [
      [105, 1.2, 5],
      [210, 1.4, 4],
      [410, 1.2, 2],
      [4200, 0.8, -4],
    ],
    knock: 0.12,
  },
  steel: {
    long: 5,
    soft: 0.16,
    place: 0.13,
    body: [
      [115, 1.2, 4],
      [230, 1.6, 3],
      [2600, 0.9, 2.5],
    ],
    knock: 0.07,
  },
  harp: {
    long: 5.5,
    soft: 0.3,
    place: 0.36,
    body: [
      [240, 0.8, 3],
      [3500, 0.7, -3],
    ],
    knock: 0.03,
  },
  koto: {
    long: 2.6,
    soft: 0.14,
    place: 0.08,
    body: [
      [520, 1.4, 5],
      [1500, 1.5, 3],
    ],
    knock: 0.12,
  },
  muted: {
    long: 0.42,
    soft: 0.5,
    place: 0.1,
    body: [
      [180, 1.2, 4],
      [900, 1, 2],
    ],
    knock: 0.1,
  },
  clean: {
    long: 4.2,
    soft: 0.24,
    place: 0.22,
    body: [
      [340, 0.8, 2],
      [2300, 0.9, 4],
      [6500, 0.7, -8],
    ],
    knock: 0.03,
  },
}
const pluck = (kind) => (n) => {
  const w = woods[kind],
    long = w.long * clamp(2 ** ((52 - n.key) / 20), 0.22, 1.5),
    s = { ...w, long },
    a = string(n, { ...s, tune: 0.9996 }),
    b = string(n, { ...s, tune: 1.0005, place: w.place * 1.2 }),
    out = pair(a.length)
  for (let i = 0; i < a.length; i++) {
    out[0][i] = a[i] * 0.74 + (b[i] ?? 0) * 0.34
    out[1][i] = a[i] * 0.34 + (b[i] ?? 0) * 0.74
  }
  const knock = puff(n, 0.08, 190, 0.8, 0.012)
  out.forEach((x) => add(x, knock, w.knock * n.vel))
  return keyed(out, n.len, kind === 'harp' ? 1.4 : 0.14, 0.0006)
}

// ---------------------------------------------------------------- bass

/** Electric bass with fingers. A quiet sine keeps the lowest tone steady. */
function bass(n) {
  const long = clamp(5.5 - (n.key - 28) * 0.07, 1.8, 5.5),
    x = string(n, {
      long,
      soft: 0.62,
      place: 0.2,
      body: [
        [90, 0.9, 2],
        [750, 0.9, 3],
        [3000, 0.7, -5],
      ],
      burst: 0.42,
    }),
    env = shape(0.006, long * 0.5, 0.25, 0.09, n.len)
  for (let i = 0; i < x.length; i++)
    x[i] = tanh((x[i] * 0.95 + sine((n.hz * i) / rate) * 0.34 * env(i / rate)) * 1.3) * 0.8
  add(x, puff(n, 0.04, 1300, 0.9, 0.005), 0.05 * n.vel)
  return keyed([x], n.len, 0.09, 0.002)[0]
}
/** Double bass, plucked: more wood, a shorter tone, a thump. */
function upright(n) {
  const long = clamp(2.5 - (n.key - 28) * 0.035, 0.8, 2.5),
    x = string(n, {
      long,
      soft: 0.72,
      place: 0.28,
      body: [
        [98, 1.6, 5],
        [175, 1.5, 3],
        [420, 1.2, 2],
        [1100, 0.9, 1],
        [3500, 0.7, -7],
      ],
      burst: 0.36,
    }),
    env = shape(0.012, long * 0.45, 0.12, 0.1, n.len)
  for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.9 + sine((n.hz * i) / rate) * 0.42 * env(i / rate)
  add(x, puff(n, 0.09, 130, 1, 0.022), 0.4 * n.vel)
  add(x, puff(n, 0.03, 2100, 0.8, 0.004), 0.05 * n.vel)
  return keyed([x], n.len, 0.12, 0.003)[0]
}
/** Two waves an octave apart through a filter that closes after each attack. */
function synthbass(n) {
  const env = shape(0.003, 0.24, 0.62, 0.07, n.len),
    open = shape(0.002, 0.19, 0.22, 0.08, n.len),
    hz = pitch(n, { glide: n.glide ?? 0 }),
    saw = wave('saw')(n.hz / rate),
    square = wave('square')(n.hz / rate),
    f = new Filter(),
    g = new Filter()
  let p = 0.1,
    q = n.rnd() * 0.3
  return mono(size(n.len + 0.09), (t, i) => {
    const inc = hz(t) / rate
    p += inc
    q += inc * 1.004
    if (!(i & 7)) {
      const cut = min(11000, (110 + n.hz * 1.6 + open(t) * mix(700, 3600, n.vel)) * n.open)
      f.set(cut, 1.15)
      g.set(cut * 1.1, 0.62)
    }
    const x = at(saw, p) * 0.42 + at(square, q) * 0.3 + sine(p) * 0.55
    return tanh(g.run(tanh(f.run(x) * 1.7)) * 1.1) * env(t) * 0.82
  })
}
/** A pure low tone. A little of the octave above lets small speakers show it. */
function sub(n) {
  const env = shape(0.008, n.decay ?? 1.6, 0.55, 0.12, n.len),
    hz = pitch(n, { glide: n.glide ?? 0.05 })
  let p = 0
  return mono(size(n.len + 0.13), (t) => {
    p += hz(t) / rate
    return tanh((sine(p) + 0.14 * sine(2 * p) + 0.05 * sine(3 * p)) * (1.1 + 0.5 * n.vel)) * env(t) * 0.8
  })
}
/** Waves that beat against each other: the dark, moving bass of drum and bass. */
function reese(n) {
  const env = shape(0.012, 1, 0.9, 0.12, n.len),
    saw = wave('saw')(n.hz / rate),
    f = [new Filter(), new Filter()],
    own = [0.993, 1.007, 1.0, 0.5].map((r) => [r, n.rnd()]),
    phase = n.rnd()
  const out = pair(size(n.len + 0.13))
  for (let i = 0; i < out[0].length; i++) {
    const t = i / rate,
      s = own.map((o) => at(saw, (o[1] += (o[0] * n.hz) / rate)))
    if (!(i & 15))
      f.forEach((x, k) =>
        x.set((320 + 520 * (0.5 + 0.5 * sine(0.32 * t + phase + k * 0.08))) * n.open, 1.1),
      )
    const low = sin(TAU * own[3][1]) * 0.35 + sin(TAU * own[2][1]) * 0.25
    out[0][i] = (tanh(f[0].run(s[0] + s[2] * 0.7) * 0.8) * 0.62 + low) * env(t)
    out[1][i] = (tanh(f[1].run(s[1] + s[2] * 0.7) * 0.8) * 0.62 + low) * env(t)
  }
  return out
}

// ---------------------------------------------------------------- long tones

/**
 * Many slightly different waves at the same time, each with its own vibrato and place. This makes
 * the difference between one machine and a group of players.
 */
function group(
  n,
  {
    count,
    table = 'saw',
    cents = 7,
    vibrato = 0,
    speed = 5.4,
    wait = 0.3,
    stagger = 0,
    scoop = 0,
    spread = 0.8,
    total,
    tone,
  },
) {
  const out = pair(size(total)),
    pick = wave(table)(n.hz / rate)
  for (let k = 0; k < count; k++) {
    const place = count > 1 ? (k / (count - 1)) * 2 - 1 : 0,
      side = clamp(place * spread, -1, 1) * (k % 2 ? 1 : -1),
      off = ((count > 1 ? place : 0) * cents + n.rnd.near(cents * 0.25)) / 1200,
      late = round(n.rnd() * stagger * rate),
      drift = [n.rnd.between(0.15, 0.6), n.rnd(), n.rnd.between(1.1, 2.3), n.rnd()],
      line = pitch(n, {
        vibrato: vibrato * n.rnd.between(0.75, 1.25),
        speed: speed * n.rnd.between(0.93, 1.07),
        wait: wait * n.rnd.between(0.7, 1.4),
        scoop,
        glide: n.glide,
      }),
      l = sqrt(0.5 * (1 - side)),
      r = sqrt(0.5 * (1 + side))
    let p = n.rnd(),
      inc = 0
    for (let i = late; i < out[0].length; i++) {
      const t = (i - late) / rate
      if (!((i - late) & 15)) {
        const swim = (sine(drift[0] * t + drift[1]) + 0.5 * sine(drift[2] * t + drift[3])) * cents * 0.18
        inc = (line(t) * 2 ** (off + swim / 1200)) / rate
      }
      p += inc
      if (p > 1) p -= 1
      const x = at(pick, p)
      out[0][i] += x * l
      out[1][i] += x * r
    }
  }
  const even = 0.62 / sqrt(count)
  out.forEach((x, side) => {
    for (let i = 0; i < x.length; i++) x[i] *= even
    tone?.(x, side)
  })
  return out
}
/** A filter and a level that move with the note. */
const moving = (x, cut, level, q = 0.7, steep = true) => {
  const f = new Filter(),
    g = new Filter()
  for (let i = 0; i < x.length; i++) {
    const t = i / rate
    if (!(i & 15)) {
      const hz = min(17000, cut(t))
      f.set(hz, q)
      g.set(hz, 0.6)
    }
    const y = f.run(x[i])
    x[i] = (steep ? g.run(y) : y) * level(t)
  }
  return x
}
/** Wide, slow chord sound. `bright` from 0 to 1 opens it, `attack` and `release` are in seconds. */
function pad(n) {
  const a = n.attack ?? 0.5,
    r = n.release ?? 1.2,
    env = shape(a, 2.5, 0.85, r, n.len),
    bright = n.bright ?? 0.35,
    phase = n.rnd(),
    top = mix(420, 5200, bright ** 1.3) * n.open * (0.7 + 0.5 * n.vel)
  return group(n, {
    count: 7,
    table: n.wave ?? 'saw',
    cents: 11,
    total: n.len + r,
    tone: (x, side) => {
      moving(
        x,
        (t) =>
          top * (0.55 + 0.45 * min(1, t / (a * 1.6)) + 0.16 * sine(0.13 * t + phase + side * 0.2)) +
          n.hz * 0.6,
        env,
        0.75,
      )
      filtered(x, biquad('high', 130, 0.6))
    },
  })
}
/** Glassy long tone from two moving sines and air. */
function glass(n) {
  const a = n.attack ?? 0.35,
    r = n.release ?? 1.8,
    env = shape(a, 3, 0.75, r, n.len),
    out = pair(size(n.len + r)),
    air = new Filter().set(clamp(n.hz * 4, 2000, 9000), 2.5),
    p = [n.rnd(), n.rnd(), n.rnd()]
  for (let i = 0; i < out[0].length; i++) {
    const t = i / rate,
      w = n.hz * t,
      e = env(t),
      m = 0.5 + 0.5 * sine(0.11 * t + p[0])
    air.run(n.rnd() * 2 - 1)
    const high = 0.16 * n.open * (0.5 + n.vel)
    out[0][i] =
      (sine(w * 0.9988 + (0.04 + 0.08 * m) * sine(w * 2.001)) * 0.5 +
        high * sine(w * 4.003 + p[1]) * m +
        high * 0.5 * sine(w * 6.01) * (1 - m) +
        air.band * 0.035) *
      e
    out[1][i] =
      (sine(w * 1.0012 + (0.12 - 0.08 * m) * sine(w * 2.003)) * 0.5 +
        high * sine(w * 3.997 + p[2]) * (1 - m) +
        high * 0.5 * sine(w * 5.99) * m +
        air.band * 0.035) *
      e
  }
  return out
}
/** A section of bowed strings. Short notes get a quicker bow by themselves. */
function strings(n) {
  const short = n.len < 0.32,
    a = n.attack ?? (short ? 0.028 : mix(0.2, 0.075, n.vel)),
    r = n.release ?? (short ? 0.16 : 0.38),
    env = shape(a, 1.6, 0.86, r, n.len),
    low = n.key < 48,
    top = mix(1900, 6200, n.vel) * n.open
  const bow = new Filter().set(clamp(n.hz * 5, 1800, 5200), 0.8)
  return group(n, {
    count: 8,
    cents: low ? 6 : 9,
    vibrato: short ? 0 : low ? 9 : 15,
    speed: low ? 4.9 : 5.6,
    wait: 0.18,
    stagger: short ? 0.012 : 0.035,
    total: n.len + r,
    tone: (x) => {
      const swell = n.rnd()
      for (let i = 0; i < x.length; i++) {
        bow.run(n.rnd() * 2 - 1)
        x[i] += bow.band * 0.045 * (1 + 2.4 * exp(-i / (0.05 * rate)))
      }
      moving(
        x,
        (t) => top * (0.72 + 0.28 * env(t)),
        (t) => env(t) * (0.93 + 0.07 * sine(0.7 * t + swell)),
        0.6,
        false,
      )
      for (const [hz, q, boost] of [
        [290, 1.3, 3],
        [480, 1.4, 2.5],
        [1050, 1, -3],
        [2500, 0.8, 2.5],
      ])
        filtered(x, biquad('peak', hz, q, boost))
      filtered(x, biquad('high', max(45, n.hz * 0.7), 0.7))
    },
  })
}
const vowels = {
  ah: [
    [730, 1, 7],
    [1090, 0.55, 9],
    [2440, 0.22, 12],
    [3400, 0.12, 13],
  ],
  oh: [
    [480, 1, 7],
    [860, 0.42, 9],
    [2400, 0.09, 12],
    [3300, 0.05, 13],
  ],
  oo: [
    [320, 1, 6],
    [750, 0.2, 9],
    [2250, 0.05, 12],
    [3200, 0.03, 13],
  ],
  ee: [
    [280, 0.9, 6],
    [2250, 0.38, 12],
    [3010, 0.26, 13],
    [3700, 0.12, 14],
  ],
}
/** Voices that sing `vowel`: ah, oh, oo or ee. */
function choir(n) {
  const r = n.release ?? 0.7,
    env = shape(n.attack ?? 0.28, 2, 0.9, r, n.len),
    parts = vowels[n.vowel ?? 'ah'] ?? vowels.ah
  return group(n, {
    count: 6,
    cents: 12,
    vibrato: 26,
    speed: 5.3,
    wait: 0.25,
    stagger: 0.05,
    scoop: 0.02,
    total: n.len + r,
    tone: (x) => {
      const src = filtered(x.slice(), biquad('low', 2600 * n.open, 0.5)),
        breath = parts.map(() => 0)
      x.fill(0)
      parts.forEach(([hz, level, q]) => {
        const f = new Filter().set(hz * (n.key > 64 ? 1.12 : 1), q)
        for (let i = 0; i < x.length; i++) {
          f.run(src[i] + (n.rnd() * 2 - 1) * 0.03)
          x[i] += f.band * level * 2.6
        }
      })
      const e = breath.length
      for (let i = 0; i < x.length; i++) x[i] = (x[i] + src[i] * 0.12) * env(i / rate) * (e ? 1 : 0)
    },
  })
}
/** Horns and trombones: the louder, the brighter. The tone falls into its place from below. */
function brass(n) {
  const short = n.len < 0.3,
    r = n.release ?? 0.2,
    a = n.attack ?? (short ? 0.022 : mix(0.11, 0.045, n.vel)),
    env = shape(a, 0.7, 0.78, r, n.len),
    top = mix(700, 5200, n.vel ** 1.2) * n.open
  return group(n, {
    count: 4,
    cents: 5,
    vibrato: short ? 0 : 8,
    speed: 4.8,
    wait: 0.5,
    stagger: 0.012,
    scoop: 0.035,
    spread: 0.55,
    total: n.len + r,
    tone: (x) => {
      moving(x, (t) => 180 + n.hz + top * env(t) ** 1.5 * (1 + 0.35 * exp(-t * 14)), env, 0.7)
      for (const [hz, q, boost] of [
        [520, 1.1, 3.5],
        [1300, 1, 2],
        [6000, 0.7, -4],
      ])
        filtered(x, biquad('peak', hz, q, boost))
      for (let i = 0; i < x.length; i++) x[i] = tanh(x[i] * 1.5) * 0.95
    },
  })
}
/** Flute and other pipes: few overtones, breath at the pitch, a soft start. */
const pipe = (parts, breath, vibrato) => (n) => {
  const r = 0.13,
    env = shape(n.attack ?? mix(0.075, 0.035, n.vel), 0.5, 0.88, r, n.len),
    hz = pitch(n, { vibrato, speed: 5.1, wait: 0.3, glide: n.glide ?? 0.03, scoop: 0.012 }),
    f = new Filter().set(n.hz * 2, 2.2),
    g = new Filter().set(n.hz, 5)
  let p = 0
  const x = mono(size(n.len + r), (t) => {
    p += hz(t) / rate
    const e = env(t),
      loud = 0.55 + 0.45 * e,
      v = t > 0.3 ? 1 + 0.07 * min(1, (t - 0.3) * 2) * sin(TAU * 5.1 * (t - 0.3)) : 1
    let s = sine(p)
    for (let k = 0; k < parts.length; k++)
      if (n.hz * (k + 2) < 16000) s += parts[k] * loud * n.open * (0.5 + 0.7 * n.vel) * sine((k + 2) * p)
    const air = n.rnd() * 2 - 1
    f.run(air)
    g.run(air)
    return (s * 0.55 * v + (f.band * 0.5 + g.band) * breath * (1 + 2.2 * exp(-t * 26))) * e
  })
  return x
}
/** A voice for melodies: `wave` is saw, square, triangle, reed or pulse25. Notes that touch slide. */
function lead(n) {
  const r = n.release ?? 0.16,
    env = shape(n.attack ?? 0.008, 0.4, 0.8, r, n.len),
    open = shape(0.004, 0.32, 0.45, 0.2, n.len),
    top = mix(1300, 6800, n.bright ?? 0.5) * n.open * (0.65 + 0.5 * n.vel)
  return group(n, {
    count: 3,
    table: n.wave ?? 'saw',
    cents: 8,
    vibrato: n.vibrato ?? 16,
    speed: 5.5,
    wait: 0.26,
    spread: 0.5,
    total: n.len + r,
    tone: (x) => moving(x, (t) => n.hz + top * (0.35 + 0.65 * open(t)), env, 0.95),
  })
}
/** Seven saws and a short envelope, for chords and quick figures. */
function supersaw(n) {
  const r = n.release ?? 0.22,
    env = shape(n.attack ?? 0.004, 0.45, n.sustain ?? 0.55, r, n.len),
    open = shape(0.003, 0.3, 0.3, 0.2, n.len),
    top = mix(1600, 9500, n.bright ?? 0.5) * n.open * (0.6 + 0.5 * n.vel)
  return group(n, {
    count: 7,
    cents: 15,
    spread: 1,
    total: n.len + r,
    tone: (x) => {
      moving(x, (t) => 200 + n.hz + top * open(t), env, 0.8)
      filtered(x, biquad('high', 150, 0.6))
    },
  })
}

// ---------------------------------------------------------------- old consoles

/** A pulse wave with 15 levels of volume that change 60 times a second, as in the consoles of 1985. */
function chip(n) {
  const pick = wave('pulse' + (n.duty ?? 25))(n.hz / rate),
    hold = n.sustain ?? 0.55,
    fall = n.decay ?? 0.22,
    chord = n.arp
  let p = 0
  return mono(size(n.len + 0.02), (t) => {
    const frame = Math.floor(t * 60) / 60,
      level = t > n.len ? 0 : round(15 * n.vel * (hold + (1 - hold) * exp(-frame / fall))) / 15,
      up = chord ? chord[Math.floor(t * 60) % chord.length] : 0,
      wobble = t > 0.22 && !chord ? 0.0045 * sin(TAU * 6 * t) : 0
    p += (n.hz * 2 ** (up / 12) * (1 + wobble)) / rate
    return at(pick, p) * level * 0.5
  })
}
const steps = (n) => {
  const pick = wave('steps')(n.hz / rate)
  let p = 0.25
  return mono(size(n.len), (t) => {
    p += n.hz / rate
    return at(pick, p) * min(1, (n.len - t) * 400, t * 900) * 0.62
  })
}

// ---------------------------------------------------------------- drums

/**
 * Cymbals and hats: hundreds of tones without order, as in a real plate, and a hiss from the stick.
 * `low` and `high` say where they lie, `long` how long they ring.
 */
function metal(n, { count, low, high, long, hiss, tilt = 0.4, rise = 0.0008 }) {
  const list = []
  for (let k = 0; k < count; k++) {
    const hz = low * (high / low) ** (n.rnd() ** 0.85)
    list.push([
      hz / n.hz,
      ((low / hz) ** tilt * (0.3 + n.rnd())) / sqrt(count),
      long * (0.35 + 0.9 * n.rnd()) * (3500 / (2000 + hz)) ** 0.7 * 1.5,
      n.rnd.near(0.7),
    ])
  }
  const out = ringing(
      n,
      list.map((x) => ((x[3] = clamp(x[3], -0.9, 0.9)), x)),
      long * 1.25,
    ),
    f = [new Filter().set(low * 1.8, 0.7), new Filter().set(low * 1.8, 0.7)]
  out.forEach((x, s) => {
    for (let i = 0; i < x.length; i++) {
      const t = i / rate
      f[s].run(n.rnd() * 2 - 1)
      x[i] =
        (x[i] * 0.8 + f[s].high * hiss * exp((-5.5 * t) / long)) *
        min(1, t / rise) *
        min(1, (x.length - i) / 400)
    }
  })
  return out
}
function kick(
  n,
  { from = 180, to = 50, drop = 0.03, long = 0.32, click = 0.35, push = 1.2, second = 0 },
) {
  let p = 0,
    q = 0
  const f = new Filter().set(3400, 0.8),
    x = mono(size(long * 1.5), (t) => {
      const hz = to + (from - to) * exp(-t / drop) + from * 1.6 * exp(-t / 0.004)
      p += hz / rate
      q += (hz * 1.52) / rate
      f.run(n.rnd() * 2 - 1)
      const body = sine(p) * exp((-4.2 * t) / long) + second * sine(q) * exp((-9 * t) / long)
      return (
        tanh((body * (0.75 + 0.35 * n.vel) + f.band * click * n.vel * exp(-t / 0.0035)) * push) * 0.92
      )
    })
  for (let i = 0; i < 600; i++) x[x.length - 1 - i] *= i / 600
  return x
}
function snare(
  n,
  { tone = 185, body = 0.6, wires = 0.75, long = 0.19, bright = 5200, push = 1.1, dull = 0.09 },
) {
  const f = new Filter().set(bright, 0.55),
    g = new Filter().set(900, 0.7),
    h = new Filter().set(bright * 0.42, 0.8),
    own = 1 + n.rnd.near(0.012)
  let p = 0,
    q = 0
  const x = mono(size(long * 1.7), (t) => {
    const bend = 1 + 0.45 * exp(-t / 0.006)
    p += (tone * own * bend) / rate
    q += (tone * own * 1.78 * bend) / rate
    f.run(n.rnd() * 2 - 1)
    h.run(n.rnd() * 2 - 1)
    g.run(f.band + h.band * 0.8)
    const drum = (sine(p) * exp(-t / dull) + 0.55 * sine(q) * exp(-t / (dull * 0.6))) * body
    // The wires answer a moment later and rattle.
    const rattle = min(1, t / 0.0018) * exp((-4 * t) / long) * (0.86 + 0.14 * sin(TAU * tone * 0.5 * t))
    return tanh((drum + g.high * wires * rattle * (0.55 + 0.6 * n.vel)) * push) * 0.85
  })
  add(x, puff(n, 0.02, 2600, 0.7, 0.002), 0.5 * n.vel)
  for (let i = 0; i < 400; i++) x[x.length - 1 - i] *= i / 400
  return x
}
function clap(n, long = 0.16) {
  const out = pair(size(long * 2.2)),
    hits = [0, 0.0105, 0.0205, 0.031].map((t) => t + n.rnd.near(0.0012))
  out.forEach((x) => {
    const f = new Filter().set(1250, 1.1),
      g = new Filter().set(2600, 0.7)
    for (let i = 0; i < x.length; i++) {
      const t = i / rate,
        w = n.rnd() * 2 - 1
      f.run(w)
      g.run(w)
      let e = 0
      hits.forEach((h, k) => t >= h && (e = max(e, exp(-(t - h) / (k === 3 ? long * 0.34 : 0.0055)))))
      x[i] = tanh((f.band * 1.5 + g.band * 0.45) * e * 1.4) * 0.8
    }
  })
  return out
}
function tom(n, hz, long = 0.45) {
  let p = 0,
    q = 0
  const x = mono(size(long * 1.6), (t) => {
    const bend = hz * (1 + 0.5 * exp(-t / 0.028))
    p += bend / rate
    q += (bend * 1.59) / rate
    return tanh((sine(p) * exp((-4.6 * t) / long) + 0.3 * sine(q) * exp((-11 * t) / long)) * 1.25) * 0.85
  })
  add(x, puff(n, 0.05, 1700, 0.7, 0.006), 0.3 * n.vel)
  return add(x, puff(n, 0.3, hz * 2, 0.8, long * 0.13), 0.12)
}
const shake = (n, hz, long, rise = 0.018) => {
  const f = new Filter().set(hz, 0.9),
    g = new Filter().set(hz * 0.6, 0.7)
  return mono(size(long * 2.4), (t) => {
    f.run(n.rnd() * 2 - 1)
    g.run(f.band)
    const grain = 0.7 + 0.3 * sin(TAU * 71 * t)
    return g.high * (t < rise ? (t / rise) ** 1.6 : exp((-5 * (t - rise)) / long)) * 0.8 * grain
  })
}
const wood = (
  n,
  hz,
  long,
  parts = [
    [1, 1, 1],
    [2.71, 0.4, 0.5],
    [5.1, 0.16, 0.3],
  ],
) =>
  ringing(
    { ...n, hz },
    parts.map(([r, l, t]) => [r * (1 + n.rnd.near(0.006)), l, t * long, 0]),
    long * 1.2,
  )

/** A plate that starts at a whisper and grows, for the bar before a new part. */
const swell = (n, seconds, low = 900) => {
  const x = metal(n, { count: 160, low, high: 13000, long: 3.4, hiss: 0.14, tilt: 0.2 }),
    k = min(x[0].length, size(seconds))
  return x.map((s) => {
    const y = s.slice(0, k).reverse()
    for (let i = 0; i < k; i++) y[i] *= min(1, (k - i) / 300) * (i / k) ** 1.1
    return y
  })
}
/** The parts of every kit. A kit only says what is different. */
const base = {
  kick: (n) =>
    kick(n, { from: 150, to: 52, drop: 0.026, long: 0.27, click: 0.5, push: 1.25, second: 0.14 }),
  snare: (n) => snare(n, { tone: 192, body: 0.62, wires: 0.8, long: 0.2 }),
  rim: (n) =>
    add(
      mono(size(0.09), () => 0),
      wood(n, 1720, 0.055, [
        [1, 0.8, 1],
        [0.27, 0.6, 1.3],
        [2.3, 0.4, 0.5],
      ])[0],
      0.7,
    ),
  clap: (n) => clap(n),
  hat: (n) =>
    metal(n, { count: 90, low: 3600, high: 15500, long: 0.052 + 0.03 * n.vel, hiss: 0.5, tilt: -0.1 }),
  pedal: (n) => metal(n, { count: 70, low: 2700, high: 12000, long: 0.085, hiss: 0.3, tilt: 0.1 }),
  open: (n) => metal(n, { count: 110, low: 3300, high: 15000, long: 0.42, hiss: 0.32, tilt: 0 }),
  ride: (n) => {
    const out = metal(n, { count: 150, low: 1900, high: 13500, long: 1.5, hiss: 0.1, tilt: 0.35 })
    const ping = wood(n, 3150, 0.34, [
      [1, 0.5, 1],
      [1.41, 0.3, 0.8],
      [2.09, 0.2, 0.6],
    ])
    return out.map((x, s) =>
      add(
        x.map((v) => v * 0.62),
        ping[s],
        0.4,
      ),
    )
  },
  crash: (n) =>
    metal(n, { count: 320, low: 620, high: 14500, long: 2.5, hiss: 0.26, tilt: 0.22, rise: 0.003 }),
  low: (n) => tom(n, 84, 0.55),
  mid: (n) => tom(n, 118, 0.46),
  high: (n) => tom(n, 164, 0.38),
  shaker: (n) => shake(n, 7600, 0.055),
  tamb: (n) => metal(n, { count: 60, low: 5200, high: 14500, long: 0.13, hiss: 0.36, tilt: 0 }),
  snap: (n) => add(clap(n, 0.09)[0], wood(n, 1450, 0.03)[0], 0.4),
  conga: (n) =>
    wood(n, 208, 0.24, [
      [1, 1, 1],
      [1.6, 0.35, 0.5],
      [2.9, 0.2, 0.25],
    ])[0],
  bongo: (n) =>
    wood(n, 392, 0.14, [
      [1, 1, 1],
      [1.62, 0.3, 0.5],
      [3, 0.2, 0.3],
    ])[0],
  block: (n) => wood(n, 860, 0.11)[0],
  bell: (n) =>
    wood(n, 562, 0.32, [
      [1, 0.8, 1],
      [1.503, 0.7, 0.9],
      [2.62, 0.3, 0.4],
    ])[0].map((v) => tanh(v * 1.6) * 0.6),
  triangle: (n) =>
    wood(n, 4120, 1.5, [
      [1, 0.5, 1],
      [1.72, 0.4, 0.9],
      [2.31, 0.3, 0.7],
      [0.39, 0.1, 0.5],
    ]),
  swell: (n) => swell(n, n.len > 0.5 ? n.len : 1.6),
}
const kits = {
  studio: {},
  lofi: {
    kick: (n) =>
      kick(n, { from: 120, to: 54, drop: 0.034, long: 0.25, click: 0.16, push: 1.6, second: 0.1 }),
    snare: (n) =>
      snare(n, { tone: 176, body: 0.62, wires: 0.72, long: 0.15, bright: 3300, push: 1.5, dull: 0.07 }),
    hat: (n) => shake(n, 6600, 0.03, 0.0012).map((v, i) => v * 0.8 + 0 * i),
    open: (n) => metal(n, { count: 80, low: 3000, high: 9500, long: 0.24, hiss: 0.4, tilt: 0.2 }),
  },
  brush: {
    kick: (n) =>
      kick(n, { from: 105, to: 58, drop: 0.03, long: 0.3, click: 0.1, push: 0.95, second: 0.22 }),
    snare: (n) => {
      const f = new Filter().set(2900, 0.6),
        x = mono(
          size(0.34),
          (t) => (f.run(n.rnd() * 2 - 1), f.band * min(1, t / 0.022) * exp(-t / 0.07) * 0.9),
        )
      return add(x, snare(n, { tone: 190, body: 0.3, wires: 0.3, long: 0.12, bright: 3600 }), 0.4)
    },
    hat: (n) => metal(n, { count: 80, low: 3400, high: 13500, long: 0.07, hiss: 0.3, tilt: 0.1 }),
  },
  electro: {
    kick: (n) => kick(n, { from: 230, to: 47, drop: 0.03, long: 0.36, click: 0.55, push: 1.8 }),
    snare: (n) => {
      const x = snare(n, { tone: 200, body: 0.5, wires: 0.75, long: 0.2, bright: 4200, push: 1.6 })
      return add(x, clap(n, 0.12)[0], 0.45)
    },
    hat: (n) => square(n, 0.036),
    open: (n) => square(n, 0.3),
  },
  boom: {
    kick: (n) =>
      kick(n, { from: 150, to: hertz(n.tuned ?? 31), drop: 0.036, long: 1.05, click: 0.3, push: 1.9 }),
    snare: (n) => snare(n, { tone: 210, body: 0.45, wires: 0.95, long: 0.16, bright: 6200, push: 1.7 }),
    hat: (n) => square(n, 0.03),
    open: (n) => square(n, 0.26),
  },
  /** The big snare with a sudden end that everybody knows from 1984. */
  neon: {
    kick: (n) => kick(n, { from: 200, to: 49, drop: 0.028, long: 0.3, click: 0.6, push: 1.7 }),
    snare: (n) => {
      const dry = snare(n, {
          tone: 172,
          body: 0.75,
          wires: 0.85,
          long: 0.22,
          bright: 4300,
          push: 1.7,
          dull: 0.11,
        }),
        cut = size(0.32),
        out = pair(cut + 900)
      out.forEach((x) => {
        const f = new Filter().set(2100, 0.5)
        add(x, dry, 0.9)
        for (let i = 0; i < x.length; i++) {
          f.run(n.rnd() * 2 - 1)
          x[i] +=
            f.band *
            0.42 *
            min(1, i / 700) *
            exp(-i / (0.3 * rate)) *
            (i < cut ? 1 : exp(-(i - cut) / 160))
        }
      })
      return out
    },
    clap: (n) => clap(n, 0.2),
    hat: (n) => square(n, 0.034),
    open: (n) => square(n, 0.28),
    low: (n) => tom(n, 92, 0.62),
    mid: (n) => tom(n, 132, 0.54),
    high: (n) => tom(n, 186, 0.46),
  },
  chip: {
    kick: (n) => {
      const pick = wave('steps')(0.004)
      let p = 0.25
      return mono(
        size(0.16),
        (t) => (
          (p += (46 + 260 * exp(-t / 0.018)) / rate),
          at(pick, p) * exp(-t / 0.075) * min(1, (0.16 - t) * 60) * 0.9
        ),
      )
    },
    snare: (n) => burst(n, 9000, 0.13, 0.05),
    hat: (n) => burst(n, 24000, 0.035, 0.012),
    open: (n) => burst(n, 24000, 0.16, 0.06),
    crash: (n) => burst(n, 12000, 0.8, 0.3),
    clap: (n) => burst(n, 6000, 0.1, 0.04),
  },
  orchestra: {
    kick: (n) => {
      const x = tom(n, 41, 1.7)
      return add(x, puff(n, 0.5, 90, 0.8, 0.12, 0.006), 0.7)
    },
    snare: (n) => snare(n, { tone: 205, body: 0.4, wires: 0.75, long: 0.2, bright: 4700, push: 0.95 }),
    low: (n) => timpani({ ...n, hz: 65.4 }),
    mid: (n) => timpani({ ...n, hz: 87.3 }),
    high: (n) => timpani({ ...n, hz: 98 }),
    crash: (n) =>
      metal(n, { count: 380, low: 480, high: 13500, long: 3.6, hiss: 0.2, tilt: 0.28, rise: 0.006 }),
  },
}
/** Noise that changes only `hz` times a second, from the counter in the old chips. */
function burst(n, hz, seconds, fall) {
  let now = 0,
    next = 0
  return mono(size(seconds), (t, i) => {
    if (i >= next) {
      now = n.rnd() < 0.5 ? -1 : 1
      next += rate / hz
    }
    return (
      now *
      (round(15 * exp(-(Math.floor(t * 60) / 60) / fall)) / 15) *
      0.45 *
      min(1, (seconds - t) * 300)
    )
  })
}
/** Hats of the drum machines: six squares that do not fit together, above 7 kHz. */
function square(n, long) {
  const tones = [205.3, 304.4, 369.6, 522.7, 540, 800].map((hz) => [
      hz * 1.9 * (1 + n.rnd.near(0.004)),
      n.rnd(),
    ]),
    f = new Filter().set(9800, 0.9),
    g = new Filter().set(7200, 0.7),
    pick = wave('square')(0.012)
  return mono(size(long * 3.2 + 0.01), (t) => {
    let s = 0
    for (const x of tones) s += at(pick, (x[1] += x[0] / rate))
    f.run(s * 0.17 + (n.rnd() * 2 - 1) * 0.35)
    g.run(f.band)
    return g.high * exp(-t / long) * min(1, t * 3000) * 0.95 * min(1, (long * 3.2 + 0.01 - t) * 200)
  })
}
/** Kettle drum with a pitch: the overtones 1.5 and 2 of the skin give it a note. */
function timpani(n) {
  const long = 2.6,
    out = ringing(
      n,
      [
        [1, 1, 1, 0.1],
        [1.504, 0.62, 0.8, -0.2],
        [1.99, 0.32, 0.6, 0.2],
        [2.44, 0.16, 0.45, 0],
        [0.86, 0.3, 0.2, 0],
        [2.9, 0.09, 0.3, 0],
      ].map(([r, l, t, s]) => [r, l * (r > 1.9 ? 0.4 + n.vel : 1), t * long, s]),
      long,
    ),
    knock = puff(n, 0.2, n.hz * 2.2, 0.7, 0.03)
  out.forEach((x) => add(x, knock, 0.45 * (0.3 + n.vel)))
  return keyed(out, max(n.len, 1.4), 0.6, 0.002)
}

export const drumNames = Object.keys(base)
export const kitNames = [...Object.keys(kits), 'jazz']
/** Kits that are recordings, with their place in the file. */
export const kitBanks = {
  studio: [128, 0],
  lofi: [128, 0],
  jazz: [128, 32],
  brush: [128, 40],
  orchestra: [128, 48],
}
export const drum = (kit, name) => {
  if (!kitNames.includes(kit)) throw Error(`There is no drum kit "${kit}". Kits: ${kitNames.join(', ')}`)
  const play = kits[kit]?.[name] ?? base[name]
  if (!play) throw Error(`There is no drum "${name}". Drums: ${drumNames.join(', ')}`)
  return play
}

// ---------------------------------------------------------------- transitions

/** Noise and a tone that climb for the whole length and stop where the new part begins. */
function riser(n) {
  const f = [new Filter(), new Filter()],
    out = pair(size(n.len)),
    hiss = [noise('white', n.rnd), noise('white', n.rnd)]
  let p = 0
  for (let i = 0; i < out[0].length; i++) {
    const u = i / out[0].length
    if (!(i & 15)) f.forEach((x) => x.set(280 * 26 ** u, 1.7))
    p += (n.hz * 2 ** (u * 2)) / rate
    const e = u ** 2 * min(1, (out[0].length - i) / 500)
    out.forEach((x, s) => {
      f[s].run(hiss[s]())
      x[i] = (f[s].band * 0.8 + sine(p) * 0.12) * e
    })
  }
  return out
}
/** A low blow with air after it, for the first beat of a big part. */
function impact(n) {
  const x = kick(n, { from: 110, to: 34, drop: 0.07, long: 1.7, click: 0.3, push: 1.5 }),
    out = metal(n, {
      count: 160,
      low: 260,
      high: 7000,
      long: 1.9,
      hiss: 0.18,
      tilt: 0.5,
      rise: 0.004,
    }).map((s) => s.map((v) => v * 0.45))
  return out.map((s) => add(new Float32Array(max(s.length, x.length)), s)).map((s) => add(s, x, 0.8))
}
/** Dust on a record, for the whole song. */
function vinyl(n) {
  const out = pair(size(n.len)),
    hiss = [new Filter().set(3800, 0.5), new Filter().set(3800, 0.5)]
  out.forEach((x, s) => {
    for (let i = 0; i < x.length; i++) {
      hiss[s].run(n.rnd() * 2 - 1)
      x[i] = hiss[s].band * 0.055
    }
  })
  const count = round(n.len * 13)
  for (let k = 0; k < count; k++) {
    const i = Math.floor(n.rnd() * (out[0].length - 200)),
      big = n.rnd() ** 7,
      side = n.rnd(),
      hz = n.rnd.between(1400, 5200)
    for (let j = 0; j < 160; j++) {
      const v = sin((TAU * hz * j) / rate) * exp(-j / (9 + big * 30)) * (0.1 + big * 0.9)
      out[0][i + j] += v * (1 - side * 0.7)
      out[1][i + j] += v * (0.3 + side * 0.7)
    }
  }
  return out
}
/** Rain on leaves outside of the window. */
function rain(n) {
  const out = pair(size(n.len))
  out.forEach((x) => {
    const soft = noise('pink', n.rnd),
      f = new Filter().set(1500, 0.5),
      g = new Filter().set(420, 0.6)
    for (let i = 0; i < x.length; i++) {
      f.run(soft())
      g.run(f.band)
      x[i] = g.high * 0.5
    }
  })
  for (let k = 0, c = round(n.len * 46); k < c; k++) {
    const i = Math.floor(n.rnd() * (out[0].length - 900)),
      hz = n.rnd.between(900, 4600),
      level = 0.05 + 0.26 * n.rnd() ** 5,
      side = n.rnd()
    for (let j = 0; j < 800; j++) {
      const v = sin((TAU * hz * (1 + j / 9000) * j) / rate) * exp(-j / 70) * level * min(1, j / 12)
      out[0][i + j] += v * (1 - side)
      out[1][i + j] += v * side
    }
  }
  return out
}

// ---------------------------------------------------------------- the list

/**
 * For each instrument: how to calculate it, what it is in General MIDI, the notes that suit it, how
 * loud it stands in a mix, its share of the room, and the lowest tone that it needs (`cut`, in Hz).
 * With `bank` it is a recording, and the calculated one only steps in without the network.
 * `quick` is the recording for short notes.
 */
const has = (play, midi, range, role, more = {}) => ({ play, midi, range, role, ...more })
export const instruments = {
  piano: has(piano, 0, [28, 100], 'keys', { room: 0.16, bank: [0, 0] }),
  felt: has((n) => piano({ ...n, felt: n.felt ?? 1 }), 0, [33, 90], 'keys', { room: 0.24 }),
  epiano: has(epiano, 4, [36, 88], 'keys', { room: 0.14, tremolo: 0.25, chorus: 0.25 }),
  organ: has(
    (n) =>
      group(n, {
        count: 2,
        table: 'organ',
        cents: 3,
        vibrato: 5,
        speed: 6.4,
        wait: 0,
        total: n.len + 0.06,
        tone: (x) => moving(x, () => 5200 * n.open, shape(0.008, 1, 0.95, 0.06, n.len), 0.6, false),
      }),
    16,
    [36, 90],
    'keys',
    { room: 0.16, chorus: 0.4 },
  ),
  vibes: has(mallet('vibes'), 11, [53, 89], 'bells', { room: 0.24 }),
  marimba: has(mallet('marimba'), 12, [45, 96], 'bells', { room: 0.2, bank: [0, 12], free: true }),
  xylophone: has(mallet('marimba'), 13, [65, 108], 'bells', { room: 0.24, bank: [0, 13], free: true }),
  kalimba: has(mallet('kalimba'), 108, [55, 93], 'bells', { room: 0.24 }),
  musicbox: has(mallet('musicbox'), 10, [60, 100], 'bells', { room: 0.3 }),
  glock: has(mallet('glock'), 9, [72, 108], 'bells', { room: 0.3, bank: [0, 9], free: true }),
  celesta: has(mallet('celesta'), 8, [60, 108], 'bells', { room: 0.28, bank: [0, 8] }),
  tubular: has(mallet('bell'), 14, [55, 79], 'bells', { room: 0.4, bank: [0, 14] }),
  bell: has(mallet('bell'), 14, [48, 84], 'bells', { room: 0.4 }),
  nylon: has(pluck('nylon'), 24, [40, 84], 'keys', { room: 0.18, bank: [0, 24] }),
  steel: has(pluck('steel'), 25, [40, 86], 'keys', { room: 0.16, bank: [0, 25] }),
  clean: has(pluck('clean'), 27, [40, 88], 'keys', { room: 0.2, chorus: 0.4 }),
  muted: has(pluck('muted'), 28, [40, 84], 'keys', { room: 0.12, bank: [0, 28] }),
  harp: has(pluck('harp'), 46, [36, 100], 'bells', { room: 0.34, bank: [0, 46], release: 1.4 }),
  koto: has(pluck('koto'), 107, [48, 88], 'bells', { room: 0.24, bank: [0, 107] }),
  accordion: has(lead, 21, [48, 89], 'keys', { room: 0.18, bank: [0, 21] }),
  bass: has(bass, 33, [28, 55], 'bass', { cut: 32, bank: [0, 33] }),
  upright: has(upright, 32, [28, 55], 'bass', { cut: 34, room: 0.06, bank: [0, 32] }),
  synthbass: has(synthbass, 38, [26, 55], 'bass', { cut: 32 }),
  sub: has(sub, 39, [24, 48], 'bass', { cut: 28 }),
  reese: has(reese, 39, [26, 50], 'bass', { cut: 30 }),
  pad: has(pad, 89, [40, 88], 'pad', { room: 0.32, cut: 150 }),
  glass: has(glass, 88, [48, 96], 'pad', { room: 0.42, cut: 150 }),
  strings: has(strings, 48, [33, 100], 'pad', { room: 0.36, bank: [0, 49], quick: [0, 48], swell: 0.3 }),
  violins: has(strings, 48, [55, 103], 'lead', {
    room: 0.36,
    bank: [20, 49],
    quick: [20, 48],
    swell: 0.3,
  }),
  violas: has(strings, 48, [48, 88], 'pad', { room: 0.36, bank: [30, 49], quick: [30, 48], swell: 0.3 }),
  cellos: has(strings, 48, [36, 76], 'pad', {
    room: 0.34,
    bank: [40, 49],
    quick: [40, 48],
    swell: 0.3,
    cut: 55,
  }),
  basses: has(strings, 48, [28, 60], 'bass', {
    room: 0.3,
    bank: [50, 49],
    quick: [50, 48],
    swell: 0.2,
    cut: 36,
  }),
  tremolo: has(strings, 44, [33, 100], 'pad', { room: 0.36, bank: [0, 44], swell: 0.3 }),
  pizzicato: has(pluck('muted'), 45, [33, 96], 'keys', { room: 0.36, bank: [0, 45], free: true }),
  violin: has(strings, 40, [55, 100], 'lead', { room: 0.34, bank: [0, 40], swell: 0.25 }),
  cello: has(strings, 42, [36, 76], 'lead', { room: 0.32, bank: [0, 42], swell: 0.25, cut: 55 }),
  choir: has(choir, 52, [43, 81], 'pad', { room: 0.42, bank: [0, 52], swell: 0.25 }),
  brass: has(brass, 61, [34, 80], 'lead', { room: 0.3, bank: [0, 61], swell: 0.2 }),
  horns: has(brass, 60, [34, 77], 'lead', { room: 0.38, bank: [0, 60], swell: 0.25 }),
  trumpet: has(brass, 56, [54, 84], 'lead', { room: 0.32, bank: [0, 56] }),
  trombone: has(brass, 57, [34, 70], 'lead', { room: 0.32, bank: [0, 57] }),
  sax: has(lead, 66, [44, 76], 'lead', { room: 0.26, bank: [0, 66] }),
  oboe: has(pipe([0.6, 0.5, 0.3, 0.2, 0.1], 0.04, 12), 68, [58, 91], 'lead', {
    room: 0.3,
    bank: [0, 68],
  }),
  bassoon: has(pipe([0.7, 0.5, 0.3, 0.15], 0.03, 8), 70, [34, 72], 'lead', {
    room: 0.3,
    bank: [0, 70],
    cut: 50,
  }),
  flute: has(pipe([0.34, 0.13, 0.05, 0.02], 0.16, 14), 73, [60, 96], 'lead', {
    room: 0.3,
    bank: [0, 73],
  }),
  whistle: has(pipe([0.05, 0.02], 0.07, 22), 78, [67, 98], 'lead', { room: 0.32 }),
  clarinet: has(pipe([0.05, 0.52, 0.04, 0.3, 0.03, 0.14, 0.02, 0.06], 0.05, 5), 71, [50, 89], 'lead', {
    room: 0.26,
    bank: [0, 71],
  }),
  lead: has(lead, 81, [48, 96], 'lead', { room: 0.18 }),
  supersaw: has(supersaw, 90, [40, 96], 'keys', { room: 0.24 }),
  chip: has(chip, 80, [36, 100], 'lead', { dry: true, high: 10500 }),
  steps: has(steps, 38, [28, 76], 'bass', { dry: true, cut: 30, high: 7000 }),
  timpani: has(timpani, 47, [36, 57], 'drums', { room: 0.3, bank: [0, 47], free: true, cut: 34 }),
  riser: has(riser, 119, [36, 84], 'air', { room: 0.2 }),
  impact: has(impact, 127, [24, 60], 'drums', { room: 0.36 }),
  vinyl: has(vinyl, null, [60, 60], 'dust', { dry: true }),
  rain: has(rain, null, [60, 60], 'dust', { dry: true }),
}
