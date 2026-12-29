/*
 * Sound effects from layers. An effect is a function that gets `s` and adds layers to it: tones,
 * noise, struck materials, plucked strings, grains, motors. Then it can put the result in a room.
 * Three takes of an effect differ like three real strokes, and every run gives the same three.
 */
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import * as dsp from './dsp.mjs'
import { facts } from './measure.mjs'
import { bring, strength } from './song.mjs'

const { at, clamp, Filter, gain, noise, pair, path, random, rate, sine, wave } = dsp
const round = Math.round
const wrong = (text) => {
  throw Error(text)
}

/** Tones of struck things: ratios to the lowest one, levels, and how long each one rings. */
const materials = {
  wood: {
    parts: [
      [1, 1, 1],
      [2.572, 0.5, 0.6],
      [4.644, 0.3, 0.42],
      [6.984, 0.18, 0.3],
      [9.723, 0.1, 0.22],
    ],
    long: 0.11,
    noise: 0.5,
    damp: 1.1,
  },
  metal: {
    parts: [
      [1, 0.8, 1],
      [1.41, 0.5, 0.9],
      [2.03, 0.6, 0.85],
      [2.756, 0.55, 0.75],
      [3.61, 0.4, 0.62],
      [4.52, 0.35, 0.55],
      [5.404, 0.34, 0.5],
      [7.13, 0.24, 0.4],
      [8.933, 0.18, 0.3],
      [11.4, 0.1, 0.2],
    ],
    long: 1.1,
    noise: 0.25,
    damp: 0.45,
  },
  glass: {
    parts: [
      [1, 1, 1],
      [2.32, 0.6, 0.7],
      [4.25, 0.45, 0.5],
      [6.63, 0.3, 0.36],
      [9.38, 0.2, 0.26],
    ],
    long: 0.6,
    noise: 0.22,
    damp: 0.4,
  },
  stone: {
    parts: [
      [1, 1, 1],
      [1.83, 0.7, 0.7],
      [2.94, 0.5, 0.5],
      [4.37, 0.3, 0.4],
      [6.2, 0.16, 0.3],
    ],
    long: 0.05,
    noise: 1,
    damp: 1,
  },
  plastic: {
    parts: [
      [1, 1, 1],
      [1.72, 0.45, 0.7],
      [3.05, 0.35, 0.5],
      [4.9, 0.16, 0.35],
    ],
    long: 0.045,
    noise: 0.45,
    damp: 1,
  },
  ceramic: {
    parts: [
      [1, 0.9, 1],
      [2.13, 0.6, 0.75],
      [3.46, 0.5, 0.6],
      [5.2, 0.34, 0.45],
      [7.7, 0.18, 0.3],
    ],
    long: 0.26,
    noise: 0.35,
    damp: 0.6,
  },
  bell: {
    parts: [
      [0.5, 0.3, 1.5],
      [1, 0.8, 1],
      [1.19, 0.4, 0.85],
      [1.5, 0.25, 0.6],
      [2, 0.6, 0.72],
      [2.51, 0.2, 0.42],
      [3.01, 0.22, 0.36],
      [4.1, 0.16, 0.25],
    ],
    long: 2.4,
    noise: 0.1,
    damp: 0.2,
  },
  skin: {
    parts: [
      [1, 1, 1],
      [1.594, 0.6, 0.7],
      [2.136, 0.42, 0.55],
      [2.296, 0.36, 0.5],
      [2.653, 0.3, 0.42],
      [2.918, 0.22, 0.36],
    ],
    long: 0.24,
    noise: 0.4,
    damp: 0.9,
  },
  coin: {
    parts: [
      [1, 0.9, 1],
      [1.504, 0.55, 0.9],
      [2.21, 0.5, 0.8],
      [2.98, 0.42, 0.6],
      [4.03, 0.26, 0.46],
      [5.6, 0.14, 0.3],
    ],
    long: 0.42,
    noise: 0.12,
    damp: 0.25,
  },
}
export const materialNames = Object.keys(materials)
const vowels = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [270, 2290, 3010],
  o: [570, 840, 2410],
  u: [300, 870, 2240],
}

/** [attack, fall] or [attack, hold, fall] in seconds, or any moving value over the length. */
function envelope(env, len, whole) {
  if (env === undefined) return whole ? () => 1 : envelope([0.002, len], len)
  if (typeof env === 'function' || Array.isArray(env[0]) || env.length > 3) {
    const p = path(env)
    return (t) => p(t / len)
  }
  if (!Array.isArray(env)) wrong('`env` looks like [0.002, 0.2]: attack and fall in seconds.')
  const [a, hold, fall] = env.length === 2 ? [env[0], 0, env[1]] : env
  return (t) => {
    if (t < a) return Math.sin((Math.PI / 2) * (t / a))
    const past = t - a - hold
    // Falls by 60 dB in the given time, and ends at a true zero.
    return past <= 0 ? 1 : past >= fall ? 0 : Math.exp((-6.9 * past) / fall) - 0.001 * (past / fall)
  }
}

export function stage({ name, take = 0, length, loop = false, seed = 1 }) {
  const rnd = random(`${seed} ${name} ${take}`),
    tail = loop ? 4 : 6,
    total = round((length + tail) * rate)
  const out = pair(total)
  /** Nothing has been heard after this point, so no step has to calculate it. */
  let end = 0
  const seconds = (x) => clamp(x, 0.002, length + tail)

  /** Adds one mono row with its level, place and own small effects. */
  function lay(x, o, len) {
    if (o.filter) {
      const kind = o.filter.kind ?? 'low',
        hz = path(o.filter.hz, true) ?? wrong('A filter needs `hz`.'),
        q = path(o.filter.q ?? 0.8),
        f = new Filter(),
        g = new Filter()
      // In a loop the filter has to know what came before the start: the end.
      if (loop && x.length === round(length * rate)) {
        f.set(hz(1, len), q(1))
        g.set(hz(1, len), 0.7)
        for (let i = Math.max(0, x.length - 24000); i < x.length; i++) {
          f.run(x[i])
          g.run(f[kind])
        }
      }
      for (let i = 0; i < x.length; i++) {
        const u = Math.min(1, i / rate / len)
        if (!(i & 7)) {
          f.set(hz(u, i / rate), q(u))
          g.set(hz(u, i / rate), 0.7)
        }
        f.run(x[i])
        x[i] = f[kind] ?? wrong(`A filter is low, band or high, not "${kind}".`)
        if (o.filter.steep) {
          g.run(x[i])
          x[i] = g[kind]
        }
      }
    }
    if (o.drive) x = dsp.drive([x], o.drive)[0]
    if (o.bits || o.hold) x = dsp.crush([x], { bits: o.bits ?? 16, rate: o.hold ?? 48000 })[0]
    if (o.above) dsp.filtered(x, dsp.biquad('high', o.above, 0.7))
    if (o.below) dsp.filtered(x, dsp.biquad('low', o.below, 0.7))
    const start = round((o.at ?? 0) * rate),
      level = o.gain ?? 0.5,
      side = path(o.pan ?? 0),
      shake = o.tremolo
    if (start < 0) wrong('`at` can not be below 0.')
    end = Math.min(total, Math.max(end, start + x.length))
    for (let i = 0; i < x.length; i++) {
      const k = start + i
      if (k >= total) break
      const p = clamp(side(Math.min(1, i / rate / len)), -1, 1),
        v =
          x[i] *
          level *
          (shake ? 1 - (shake.depth ?? 0.5) * (0.5 + 0.5 * sine((shake.hz * i) / rate)) : 1)
      out[0][k] += v * Math.sqrt(1 - Math.max(0, p))
      out[1][k] += v * Math.sqrt(1 + Math.min(0, p))
    }
    return s
  }
  const whole = (o) => loop && o.len === undefined && o.env === undefined && !o.at
  /** Joins the ends of a long noise for a loop: its overhang lies over its start. */
  const joined = (x, n) => {
    const over = x.length - n
    for (let i = 0; i < over; i++) {
      const u = i / over
      x[i] = x[i] * Math.sqrt(u) + x[n + i] * Math.sqrt(1 - u)
    }
    return x.slice(0, n)
  }
  /** Sends everything so far through a step that needs `more` seconds to fade away. */
  const through = (more, step) => {
    end = Math.min(total, end + round(more * rate))
    step(out.map((x) => x.subarray(0, end))).forEach((x, k) => out[k].set(x))
    return s
  }

  const s = {
    take,
    length,
    loop,
    rnd,
    /** Nearly `x`: each take gets a slightly different value. */
    vary: (x, part = 0.06) => x * (1 + rnd.near(part)),
    pick: (list) => rnd.pick(list),
    between: (a, b) => rnd.between(a, b),
    /** A slow wander from `low` to `high` that comes back to its start, for wind, water and engines. */
    drift(low, high, times = 3) {
      const list = Array.from({ length: 4 }, (_, k) => [
          Math.max(1, round(times * (0.6 + k * 0.7))),
          rnd(),
          1 / (1 + k * 0.6),
        ]),
        sum = list.reduce((a, x) => a + x[2], 0) * 0.75
      return (u) => {
        let v = 0
        for (const [n, p, l] of list) v += l * sine(n * u + p)
        return low + (high - low) * clamp(0.5 + v / sum / 2, 0, 1)
      }
    },
    /**
     * A tone. `hz` may move, `fm` { ratio, index } adds metal, `unison` { count, cents } makes it
     * thick, `vibrato` { hz, cents } shakes it.
     */
    tone(o) {
      const len = seconds(o.len ?? length),
        full = whole(o),
        n = round(len * rate),
        hz = path(o.hz, true) ?? wrong('A tone needs `hz`.'),
        env = envelope(o.env ?? (full ? undefined : [0.003, len]), len, full),
        pick = o.wave && o.wave !== 'sine' ? wave(o.wave) : null,
        fm = o.fm && { ratio: o.fm.ratio ?? 2, index: path(o.fm.index ?? 1) },
        shake = o.vibrato,
        many = o.unison?.count ?? 1,
        x = new Float32Array(n)
      for (let c = 0; c < many; c++) {
        const off = 2 ** (((many > 1 ? (c / (many - 1)) * 2 - 1 : 0) * (o.unison?.cents ?? 12)) / 1200)
        const step = (i) =>
          (hz(i / n, i / rate) *
            off *
            (shake ? 2 ** (((shake.cents ?? 40) / 1200) * sine((shake.hz ?? 6) * (i / rate))) : 1)) /
          rate
        let even = 1
        if (full) {
          // A whole number of turns, so that the end meets the start.
          let turns = 0
          for (let i = 0; i < n; i += 8) turns += step(i) * 8
          even = Math.max(1, round(turns)) / turns
        }
        let p = many > 1 ? rnd() : 0,
          m = 0
        for (let i = 0; i < n; i++) {
          const inc = step(i) * even
          p += inc
          let q = p
          if (fm) {
            m += inc * (full ? round(fm.ratio) : fm.ratio)
            q += (fm.index(i / n) / 6.283) * sine(m)
          }
          x[i] += pick ? at(pick(inc), q) : sine(q)
        }
      }
      for (let i = 0; i < n; i++) x[i] *= env(i / rate) / Math.sqrt(many)
      return lay(x, o, len)
    },
    /** Noise: `color` white, pink or brown, with a filter that may move. */
    noise(o) {
      const len = seconds(o.len ?? length),
        full = whole(o),
        n = round(len * rate),
        env = envelope(o.env ?? (full ? undefined : [0.002, len]), len, full),
        next = noise(o.color ?? 'white', rnd)
      if (full) {
        // Made longer than needed, filtered with the values of the loop, and then joined.
        const over = Math.min(n >> 1, round(0.6 * rate)),
          x = Float32Array.from({ length: n + over }, next)
        const { filter, ...rest } = o
        if (filter) {
          const hz = path(filter.hz, true),
            q = path(filter.q ?? 0.8),
            f = new Filter()
          for (let i = 0; i < x.length; i++) {
            if (!(i & 7)) f.set(hz((i % n) / n, i / rate), q((i % n) / n))
            f.run(x[i])
            x[i] = f[filter.kind ?? 'low']
          }
        }
        const swell = path(o.swell ?? 1),
          y = joined(x, n)
        for (let i = 0; i < n; i++) y[i] *= swell(i / n)
        return lay(y, rest, len)
      }
      const x = new Float32Array(n)
      for (let i = 0; i < n; i++) x[i] = next() * env(i / rate)
      return lay(x, o, len)
    },
    /**
     * Something is struck: `of` wood, metal, glass, stone, plastic, ceramic, bell, skin or coin.
     * `hz` is its lowest tone (small things are high), `hard` from 0 to 1 the mallet, `long` the ring.
     */
    hit(o) {
      const m =
          materials[o.of ?? 'wood'] ??
          wrong(`There is no material "${o.of}". Materials: ${materialNames.join(', ')}`),
        hz = o.hz ?? 400,
        hard = o.hard ?? 0.6,
        long = o.long ?? m.long * (400 / hz) ** 0.35,
        len = Math.min(length + tail, long * 1.6 + 0.02),
        x = new Float32Array(round(len * rate))
      for (const [ratio, level, part] of m.parts) {
        const f = hz * ratio * (1 + rnd.near(0.012))
        if (f > 18500) continue
        const loud =
            level *
            (ratio > 1 ? (0.25 + hard) * (1 + rnd.near(0.25)) : 1) *
            (f > 6000 * (0.4 + hard) ? 0.4 : 1),
          fall = 6.9 / (long * part * (1000 / (600 + f)) ** (m.damp * 0.35)),
          w = f / rate,
          start = rnd() * 0.15
        for (let i = 0; i < x.length; i++)
          x[i] += sine(w * i + start) * loud * Math.exp((-fall * i) / rate)
      }
      const dust = new Filter().set(clamp(hz * 3 * (0.5 + hard), 400, 9000), 0.7),
        short = 0.0035 + 0.006 * (1 - hard)
      for (let i = 0; i < x.length; i++) {
        dust.run(rnd() * 2 - 1)
        x[i] =
          (x[i] * 0.42 + dust.band * m.noise * (0.5 + hard) * Math.exp(-i / (short * rate))) *
          Math.min(1, i / (rate * (0.0012 - 0.001 * hard)))
      }
      return lay(x, o, len)
    },
    /** A plucked string or wire. */
    pluck(o) {
      const hz = o.hz ?? 220,
        long = o.long ?? 1,
        whole = Math.max(2, round(rate / hz)),
        line = Float64Array.from({ length: whole }, () => rnd() * 2 - 1),
        soft = o.soft ?? 0.4,
        keep = 10 ** (-3 / (long * hz)),
        len = Math.min(length + tail, long * 1.2),
        x = new Float32Array(round(len * rate))
      let k = 0,
        low = 0
      for (let i = 0; i < x.length; i++) {
        x[i] = line[k]
        low = line[k] * (1 - soft) + low * soft
        line[k] = low * keep
        k = (k + 1) % whole
      }
      return lay(x, o, len)
    },
    /** A body blow: a low tone that drops at once. For kicks, landings, explosions and steps. */
    thump(o = {}) {
      const { from = 160, to = 50, drop = 0.03, long = 0.25 } = o,
        len = long * 1.3,
        x = new Float32Array(round(len * rate))
      let p = 0
      for (let i = 0; i < x.length; i++) {
        const t = i / rate
        p += (to + (from - to) * Math.exp(-t / drop)) / rate
        x[i] =
          Math.tanh(sine(p) * 1.5 * Math.exp((-5 * t) / long)) *
          Math.min(1, t / 0.0015) *
          Math.min(1, (len - t) * 60)
      }
      return lay(x, o, len)
    },
    /**
     * Many small strokes: debris, gravel, fire, rain, coins in a bag. `rate` is how many in a
     * second and may move. `grain` gets the place in time from 0 to 1 and gives one stroke.
     */
    grains(o) {
      const len = seconds(o.len ?? length),
        many = path(o.rate ?? 30)
      for (let t = (o.at ?? 0) + 0.02 * rnd(); t < (o.at ?? 0) + len; ) {
        const u = (t - (o.at ?? 0)) / len,
          g = o.grain(u) ?? {},
          { kind = 'hit', ...rest } = g
        if (!s[kind]) wrong(`A grain is a hit, tone, noise, pluck or thump, not "${kind}".`)
        s[kind]({ ...rest, at: t, gain: (rest.gain ?? 0.5) * (o.gain ?? 1) * (0.35 + 0.65 * rnd()) })
        t += Math.max(0.0008, -Math.log(1 - rnd() * 0.999) / Math.max(0.01, many(u)))
      }
      return s
    },
    /** Air that moves past: a band of noise that rises and falls. */
    whoosh(o = {}) {
      const len = o.len ?? length
      return s.noise({
        color: 'white',
        env: [
          [0, 0],
          [o.top ?? 0.45, 1],
          [1, 0],
        ],
        ...o,
        len,
        filter: { kind: 'band', hz: o.hz ?? [300, 1800, 500], q: o.q ?? 1.4 },
      })
    },
    /**
     * A motor: one push for each cylinder, an exhaust that rings, and rattle. `rpm` may move,
     * `load` from 0 to 1 makes it work harder.
     */
    motor(o = {}) {
      const len = seconds(o.len ?? length),
        full = whole(o),
        n = round(len * rate),
        rpm = path(o.rpm ?? 900, true),
        cylinders = o.cylinders ?? 4,
        load = o.load ?? 0.5,
        env = envelope(o.env, len, true),
        fire = (i) => ((rpm(i / n, i / rate) / 120) * cylinders) / rate
      let turns = 0
      for (let i = 0; i < n; i += 8) turns += fire(i) * 8
      // The strokes repeat after all cylinders, so the loop has to end on such a round.
      const even = full ? (Math.max(1, round(turns / cylinders)) * cylinders) / turns : 1
      const strokes = Array.from({ length: cylinders }, () => [1 + rnd.near(0.12), rnd.near(0.03)]),
        pipes = (o.pipe ?? [82, 164, 251, 540, 1180]).map((hz, k) => [
          new Filter().set(hz, 5 - k * 0.6),
          1 / (1 + k * 0.55),
        ]),
        hiss = new Filter(),
        over = full ? round(0.5 * rate) : 0,
        x = new Float32Array(n + over),
        rattle = new Filter().set(2600, 1.6)
      let p = 0
      for (let i = 0; i < n + over; i++) {
        p += fire(i % n) * even
        const k = Math.floor(p) % cylinders,
          u = p - Math.floor(p),
          [loud, late] = strokes[k],
          v = clamp(u - 0.06 - late, 0, 1),
          push = loud * (Math.exp(-v * (9 - 4 * load)) * Math.min(1, v * 40))
        const w = rnd() * 2 - 1,
          src = push - 0.22 + w * push * (0.12 + 0.3 * load)
        let y = 0
        for (const [f, l] of pipes) {
          f.run(src)
          y += f.band * l
        }
        if (!(i & 31)) hiss.set(1400 + 2200 * load, 0.6)
        hiss.run(w)
        rattle.run(w * Math.exp(-u * 26))
        x[i] =
          Math.tanh((y * 0.75 + push * 0.35) * (1.2 + load * 1.6)) * 0.62 +
          hiss.band * push * 0.12 * (0.4 + load) +
          rattle.band * 0.12 * (o.rattle ?? 0.5)
      }
      const y = full ? joined(x, n) : x
      if (!full) for (let i = 0; i < n; i++) y[i] *= env(i / rate)
      return lay(y, { above: 32, ...o }, len)
    },
    /**
     * Something sticks and slips: a hinge, a floor board, a rope, brakes. `hz` is the pace of the
     * slips and moves, `body` holds the tones of the thing that it shakes.
     */
    creak(o = {}) {
      const len = seconds(o.len ?? length),
        n = round(len * rate),
        hz = path(o.hz ?? [70, 160, 90], true),
        env = envelope(
          o.env ?? [
            [0, 0],
            [0.15, 0.7],
            [0.6, 1],
            [1, 0],
          ],
          len,
        ),
        rough = o.rough ?? 0.25,
        body = (o.body ?? [430, 780, 1240, 2100, 3300]).map((f, k) => [
          new Filter().set(f * (1 + rnd.near(0.03)), 14 - k * 1.5),
          1 / (1 + k * 0.35),
        ]),
        x = new Float32Array(n)
      let p = 0,
        next = 1,
        push = 0
      for (let i = 0; i < n; i++) {
        p += hz(i / n, i / rate) / rate
        push *= 0.82
        if (p >= next) {
          push += 1 + rnd.near(rough)
          next += 1 + rnd.near(rough * 0.5)
        }
        const src = push + (rnd() * 2 - 1) * push * 0.4
        let y = src * 0.12
        for (const [f, l] of body) {
          f.run(src)
          y += f.band * l
        }
        x[i] = Math.tanh(y * 1.6) * env(i / rate)
      }
      return lay(x, { above: 180, ...o }, len)
    },
    /** A throat: `vowel` a, e, i, o or u, or two of them for a word. For monsters, robots, small animals. */
    throat(o) {
      const len = seconds(o.len ?? length),
        n = round(len * rate),
        hz = path(o.hz ?? 140, true),
        env = envelope(o.env ?? [0.02, len * 0.5, len * 0.5], len),
        list = [...(o.vowel ?? 'a')].map((v) => vowels[v] ?? wrong('A vowel is a, e, i, o or u.')),
        size = o.size ?? 1,
        bands = [0, 1, 2].map((k) => [
          new Filter(),
          path(list.length > 1 ? list.map((v) => v[k] / size) : list[0][k] / size, true),
          [1, 0.6, 0.3][k],
        ]),
        pick = wave('saw'),
        rough = o.rough ?? 0.2,
        x = new Float32Array(n)
      let p = 0,
        jitter = 0
      for (let i = 0; i < n; i++) {
        const u = i / n
        jitter = jitter * 0.997 + (rnd() * 2 - 1) * 0.006 * rough
        const inc = (hz(u, i / rate) * (1 + jitter * 3)) / rate
        p += inc
        const src =
          at(pick(inc), p) * (1 - rough * 0.5 * (sine(p / 2) > 0 ? 1 : 0)) +
          (rnd() * 2 - 1) * (o.breath ?? 0.12)
        let y = 0
        for (const [f, move, l] of bands) {
          if (!(i & 15)) f.set(move(u), 7)
          f.run(src)
          y += f.band * l
        }
        x[i] = Math.tanh(y * 1.4) * env(i / rate)
      }
      return lay(x, o, len)
    },

    // The rest works on everything that is there so far.
    /** Puts all layers into a room: `size` and `decay` in seconds, `mix` from 0 to 1. */
    room({ mix = 0.2, decay = 0.6, size = 0.3, tone = 0.5 } = {}) {
      return through(decay * 1.2 + 0.1, (all) => {
        const wet = dsp.convolve(all, dsp.room({ decay, size, tone }))
        return all.map((x, k) => x.map((v, i) => v + wet[k][i] * mix))
      })
    },
    echo(o = {}) {
      const { time = 0.16, feedback = 0.35 } = o
      return through(time * (1 + 7 / -Math.log(clamp(feedback, 0.01, 0.9))), (all) =>
        dsp.echo(all, { mix: 0.3, ...o, time, feedback }),
      )
    },
    drive(amount = 0.3) {
      return through(0, (all) => dsp.drive(all, amount))
    },
    crush(o) {
      return through(0, (all) => dsp.crush(all, o))
    },
    chorus(amount = 0.5) {
      return through(0.05, (all) => dsp.chorus(all, amount))
    },
    filter(kind, hz, q = 0.7, boost = 0) {
      return through(0.05, (all) => dsp.eq(all, kind, hz, q, boost))
    },
  }
  return { s, result: () => (loop ? out : out.map((x) => x.slice(0, end))) }
}

const loudest = { loud: -8, normal: -12, soft: -18, quiet: -24, bed: -26 }
/** One take of one effect, trimmed, levelled and ready for a file. */
export function make(name, effect, take, seed = 1) {
  const { length = 1, loop = false, level = 'normal' } = effect
  if (typeof effect.make !== 'function') wrong(`"${name}" needs make(s) { ... }.`)
  if (!(length > 0 && length <= 60)) wrong(`"${name}": length is in seconds, at most 60.`)
  const goal = typeof level === 'number' ? level : loudest[level]
  if (goal === undefined)
    wrong(`"${name}": level is ${Object.keys(loudest).join(', ')} or a number in dB.`)
  const { s, result } = stage({ name, take, length, loop, seed })
  effect.make(s)
  let sound = result()
  if (sound.some((x) => x.some((v) => !Number.isFinite(v))))
    wrong(`"${name}" gives values that are no numbers. Look for a value that is missing or zero.`)
  if (loop) sound = dsp.folded(sound, round(length * rate))
  const edge = loop ? Math.min(sound[0].length, rate) : 0
  if (edge)
    sound = sound.map((x) =>
      Float32Array.from([...x.subarray(x.length - edge), ...x, ...x.subarray(0, edge)]),
    )
  dsp.eq(sound, 'high', loop ? 24 : 22, 0.7)
  if (!effect.stereo) {
    const m = sound[0].map((v, i) => (v + sound[1][i]) / 2)
    sound = [m]
  }
  const now = strength(sound.length > 1 ? sound : [sound[0], sound[0]])
  if (now < 1e-6) wrong(`"${name}" is silent.`)
  const up = gain(goal) / now
  sound = dsp.limit(
    sound.map((x) => x.map((v) => v * up)),
    -1.2,
    0.05,
  )
  const pressed = -sound.deepest
  if (edge) sound = sound.map((x) => x.slice(edge, x.length - edge))
  else {
    // An effect starts at once, and ends when nothing can be heard any more.
    let top = 0
    for (const x of sound) for (const v of x) top = Math.max(top, Math.abs(v))
    const loud = (i, part) => sound.some((x) => Math.abs(x[i]) > top * part)
    let from = 0,
      to = sound[0].length
    while (from < to && !loud(from, 0.004)) from++
    while (to > from && !loud(to - 1, 0.0018)) to--
    from = Math.max(0, from - 24)
    to = Math.min(sound[0].length, to + 240)
    const fade = Math.min(720, (to - from) >> 2)
    sound = sound.map((x) => {
      const y = x.slice(from, to)
      for (let i = 0; i < 24 && i < y.length; i++) y[i] *= i / 24
      for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= Math.sin((Math.PI / 2) * (i / fade))
      return y
    })
  }
  return { sound, pressed }
}

export async function loadEffects(file) {
  const set = await bring(file, {})
  if (!set?.sounds || !Object.keys(set.sounds).length)
    wrong('The file has to export { title, sounds: { jump: { length, make(s) {} } } }.')
  for (const name of Object.keys(set.sounds))
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name))
      wrong(`"${name}" becomes a file name. Use small letters, digits and hyphens.`)
  return set
}

/** Makes all takes side by side. `jobs` holds { name, take }; the answer has the same order. */
export async function makeAll(file, set, jobs) {
  const long = ({ name }) => (set.sounds[name].length ?? 1) * (set.sounds[name].loop ? 3 : 1),
    left = jobs.map((job, index) => ({ ...job, index })).sort((a, b) => long(b) - long(a)),
    out = []
  await Promise.all(
    Array.from(
      { length: Math.min(jobs.length, Math.max(1, Math.min(8, availableParallelism() - 1))) },
      async () => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { effectKit: true, file } })
        try {
          while (left.length) {
            const job = left.shift()
            out[job.index] = await new Promise((ok, no) => {
              worker.removeAllListeners()
              worker.on('error', no)
              worker.on('message', (m) =>
                m.error
                  ? no(Error(m.error.includes(job.name) ? m.error : `"${job.name}": ${m.error}`))
                  : ok(m),
              )
              worker.postMessage(job)
            })
          }
        } finally {
          await worker.terminate()
        }
      },
    ),
  )
  return out
}
if (!isMainThread && workerData?.effectKit) {
  const loaded = loadEffects(workerData.file)
  parentPort.on('message', async ({ name, take }) => {
    try {
      const set = await loaded,
        { sound, pressed } = make(name, set.sounds[name], take, set.seed)
      parentPort.postMessage(
        { sound, pressed, facts: facts(sound) },
        sound.map((x) => x.buffer),
      )
    } catch (e) {
      parentPort.postMessage({ error: e.message })
    }
  })
}
