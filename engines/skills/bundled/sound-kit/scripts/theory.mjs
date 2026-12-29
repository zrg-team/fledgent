/*
 * Notes, scales, chords, motifs and rhythms. Everything here works in beats and in steps of a
 * scale. A part is a function that gets its section and gives notes: { at, len, key, vel }.
 */
const names = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const flat = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
export const noteName = (key) => flat[((key % 12) + 12) % 12] + (Math.floor(key / 12) - 1)
const pitchClass = (text) => {
  const [, letter, sign] = /^([a-g])([#b]?)$/i.exec(text) ?? []
  if (!letter) throw Error(`"${text}" is no note. Notes look like C, F# or Bb.`)
  return (names[letter.toLowerCase()] + (sign === '#' ? 1 : sign === 'b' ? 11 : 0)) % 12
}
/** The number of a note: c4 is 60. */
export function keyOf(text) {
  const [, letter, octave] = /^([a-g][#b]?)(-?\d)$/i.exec(text) ?? []
  if (!letter) throw Error(`"${text}" is no note. Notes look like c4, f#3 or bb5.`)
  const low = letter.toLowerCase()
  return names[low[0]] + (low[1] === '#' ? 1 : low[1] === 'b' ? -1 : 0) + (Number(octave) + 1) * 12
}
export const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  'phrygian dominant': [0, 1, 4, 5, 7, 8, 10],
  'major pentatonic': [0, 2, 4, 7, 9],
  'minor pentatonic': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  hirajoshi: [0, 2, 3, 7, 8],
  'whole tone': [0, 2, 4, 6, 8, 10],
}
/** "D dorian" as { root, scale, name }. */
export function keyFrom(text) {
  const [, root, mode] = /^([a-g][#b]?)\s*(.*)$/i.exec(String(text).trim()) ?? []
  const scale = scales[(mode || 'major').toLowerCase()]
  if (!root || !scale)
    throw Error(
      `The key "${text}" is not known. It looks like "D dorian". Scales: ${Object.keys(scales).join(', ')}`,
    )
  return { root: pitchClass(root), scale, name: text }
}
/** The key number of a step of the scale. Step 0 is the root at or above `base`. */
export function stepKey({ root, scale }, step, base = 60) {
  const n = scale.length,
    start = base + ((((root - base) % 12) + 12) % 12)
  return start + 12 * Math.floor(step / n) + scale[((step % n) + n) % n]
}

const qualities = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  5: [0, 7],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '6/9': [0, 4, 7, 9, 14],
  'm6/9': [0, 3, 7, 9, 14],
  7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  mmaj7: [0, 3, 7, 11],
  m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  aug: [0, 4, 8],
  '7#5': [0, 4, 8, 10],
  '7b5': [0, 4, 6, 10],
  'maj7#5': [0, 4, 8, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  '9sus4': [0, 5, 7, 10, 14],
  '13sus4': [0, 5, 7, 10, 14, 21],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  add11: [0, 4, 7, 17],
  9: [0, 4, 7, 10, 14],
  m9: [0, 3, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  mmaj9: [0, 3, 7, 11, 14],
  11: [0, 7, 10, 14, 17],
  m11: [0, 3, 7, 10, 14, 17],
  13: [0, 4, 7, 10, 14, 21],
  m13: [0, 3, 7, 10, 14, 21],
  maj13: [0, 4, 7, 11, 14, 21],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '7#11': [0, 4, 7, 10, 18],
  'maj7#11': [0, 4, 7, 11, 18],
  'maj9#11': [0, 4, 7, 11, 14, 18],
  '7b13': [0, 4, 7, 10, 20],
  '7alt': [0, 4, 8, 10, 13],
}
/** "Dm9/G" as { name, root, bass, tones }, with tones as distances from the root. */
export function chordFrom(text) {
  const [, root, kind, bass] = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(text) ?? []
  const plain = (kind ?? '')
    .replace(/^(?:maj|M|Δ)(?=7|9|13)/, 'maj')
    .replace(/^(?:min|-)/, 'm')
    .replace(/^m(?:aj|M)(?=7|9)/, (x) => (/^maj/.test(kind) || /^M/.test(kind) ? 'maj' : 'mmaj'))
    .replace(/^ø7?$/, 'm7b5')
    .replace(/^(?:°|o)/, 'dim')
    .replace(/^\+$/, 'aug')
    .replace(/^maj$/, '')
    .replace(/^sus$/, 'sus4')
  const tones = qualities[plain]
  if (!root || !tones)
    throw Error(
      `The chord "${text}" is not known. Examples: C, Dm9, G13, Fmaj7#11, A7b9, Bbsus2, C/E. Kinds: ${Object.keys(qualities).filter(Boolean).join(' ')}`,
    )
  return { name: text, root: pitchClass(root), bass: pitchClass(bass ?? root), tones }
}
/** "Dm9 | G13 C6 | % | -" as a list with one entry for each chord, in beats. % repeats a bar, - keeps on. */
export function progression(text, bars, beats) {
  const list = String(text)
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
  if (!list.length) throw Error('A section needs chords, for example "Dm9 | G13".')
  const out = []
  let last
  for (let b = 0; b < bars; b++) {
    let bar = list[b % list.length]
    if (bar === '%') bar = last ?? list[0]
    last = bar
    const chords = bar.split(/\s+/)
    chords.forEach((name, i) => {
      const len = beats / chords.length
      if (name === '-' && out.length) out.at(-1).len += len
      else out.push({ at: b * beats + i * len, len, ...chordFrom(name) })
    })
  }
  return out
}

/**
 * The keys for a chord, chosen so that the hand moves as little as possible from the last chord.
 * `notes` says how many, `near` is the middle, `root: false` leaves the root to the bass.
 */
export function voicing(chord, last, { notes = 4, near = 62, root = true, open = false } = {}) {
  // Third, seventh and the tones above make the colour. A chord with such a tone can do without its
  // root, which the bass has anyway. Only the root and the fifth may be doubled.
  const some = (test) => chord.tones.filter(test),
    third = some((t) => t > 1 && t < 6),
    fifth = some((t) => t > 5 && t < 9),
    seventh = some((t) => t > 8 && t < 12),
    above = some((t) => t > 12).reverse(),
    rich = seventh.length + above.length > 1
  const order =
    !root || (rich && notes < 5)
      ? [...third, ...seventh, ...above, ...fifth, 0]
      : [...third, 0, ...seventh, ...above, ...fifth]
  const tones = [...new Set(order)].slice(0, notes)
  const classes = tones.map((t) => (chord.root + t) % 12)
  for (let i = 0; classes.length < notes; i++)
    classes.push((chord.root + (i % 2 && fifth.length ? fifth[0] : 0)) % 12)
  let span = open ? 17 : 11,
    low = near - span + 1,
    high = near + span
  let best,
    least = Infinity
  const place = (k, keys) => {
    if (k === classes.length) {
      const list = [...keys].sort((a, b) => a - b)
      if (new Set(list).size < list.length) return
      let cost = 0
      const middle = list.reduce((a, b) => a + b, 0) / list.length
      cost += Math.abs(middle - near) * 0.9
      for (let i = 1; i < list.length; i++) {
        const gap = list[i] - list[i - 1]
        // Close steps sound muddy down low, and wide holes in the middle sound thin.
        if (gap <= 2) cost += list[i] < 55 ? 9 : i === list.length - 1 ? 3 : 1.2
        if (gap <= 4 && list[i] < 48) cost += 6
        if (gap > (open ? 12 : 7)) cost += (gap - (open ? 12 : 7)) * 1.5
      }
      const width = list.at(-1) - list[0]
      if (!open && width < 7) cost += 3
      if (open) cost += Math.max(0, 14 - width) * 0.8
      if (last) {
        const a = [...last].sort((x, y) => x - y)
        for (const key of list) cost += Math.min(...a.map((x) => Math.abs(x - key))) * 1.1
        cost += Math.abs(a.at(-1) - list.at(-1)) * 1.3
      }
      if (cost < least) {
        least = cost
        best = list
      }
      return
    }
    for (let key = low + ((((classes[k] - low) % 12) + 12) % 12); key <= high; key += 12)
      place(k + 1, [...keys, key])
  }
  while (!best) {
    place(0, [])
    low -= 3
    high += 3
  }
  return best
}

// ---------------------------------------------------------------- writing notes as text

const evenly = (text) =>
  String(text)
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean)
/** Takes "5 - 6 . | 3 - - -" apart. Every sign is one step, `|` closes a bar. */
function grid(text, step, beats) {
  const out = []
  const bars = evenly(text)
  let i = 0
  bars.forEach((bar, b) => {
    const signs = bar.split(/\s+/)
    if (bars.length > 1 && beats && b < bars.length - 1 && Math.abs(signs.length * step - beats) > 1e-6)
      throw Error(
        `Bar ${b + 1} of "${text}" has ${signs.length} signs, but ${beats} beats with a step of ${step} need ${beats / step}.`,
      )
    for (const sign of signs) {
      if (sign === '-' && out.length) out.at(-1).len += step
      else if (sign !== '.' && sign !== '-') {
        const [, slide, body, mark] = /^(~?)(.+?)([!?]?)$/.exec(sign)
        out.push({
          at: i * step,
          len: step,
          body,
          slide: !!slide,
          vel: mark === '!' ? 1.18 : mark === '?' ? 0.72 : 1,
        })
      }
      i++
    }
  })
  return { notes: out, length: i * step }
}
/** A tone is a step of the scale ("5", "b3", "1'", "6,") or a fixed key ("f#4"). */
function tone(text, fixed = false) {
  if (fixed) return { key: keyOf(text) }
  const [, sign, number, shift] = /^([b#]?)(\d+)([',]*)$/.exec(text) ?? []
  if (!number || Number(number) < 1)
    throw Error(
      `"${text}" is no tone. Use steps of the scale such as 1, b3, 5' (octave up), 6, (octave down), or notes such as f#4.`,
    )
  let octave = 0
  for (const c of shift) octave += c === "'" ? 1 : -1
  return { step: Number(number) - 1, octave, off: sign === 'b' ? -1 : sign === '#' ? 1 : 0 }
}

/**
 * A short musical idea. It can be moved, turned and stretched, and every change gives a new one,
 * so a whole piece can grow from a few notes. It is also a part, so it goes straight into `play`.
 */
export function motif(source, options = {}) {
  const { step = 0.5, beats = 4 } = options
  const made =
    typeof source === 'string'
      ? (() => {
          const { notes, length } = grid(source, step, beats)
          // "b3" is a flat third in a row of steps, and a low B in a row of notes.
          const all = notes.flatMap((n) => n.body.split('+')),
            fixed = !all.some((x) => /^#?\d/.test(x)) && all.some((x) => /^[a-g][#b]?\d$/i.test(x))
          return {
            length,
            notes: notes.flatMap(({ body, ...n }) =>
              body.split('+').map((x) => ({ ...n, ...tone(x, fixed) })),
            ),
          }
        })()
      : source
  return idea(made, options)
}
function idea({ notes, length }, options) {
  const change = (fn, long = length) => idea({ notes: notes.map(fn), length: long }, options)
  const part = (section) => {
    const { near = 60, gate = 0.94 } = options,
      level = options.vel ?? 0.8,
      out = []
    for (
      let from = options.from ?? 0, k = 0;
      k < (options.loop ? 1000 : 1) && from < section.beats;
      k++, from += length
    )
      for (const n of notes) {
        const at = from + n.at
        if (at >= section.beats) continue
        let key = n.key
        if (key === undefined) {
          // Seven steps make an octave in every scale of seven tones, five in a pentatonic one.
          key = stepKey(section.keyAt(at), n.step, near) + 12 * n.octave + n.off
          if (options.fit && (n.len >= 1 || at % 1 === 0)) key = section.nearest(at, key)
        }
        out.push({
          at,
          len: n.len * gate,
          key: key + (options.transpose ?? 0),
          vel: level * n.vel,
          slide: n.slide,
        })
      }
    return out
  }
  const steps = () => notes.filter((n) => n.step !== undefined)
  return Object.assign(part, {
    notes,
    beats: length,
    /** Up or down by steps of the scale. */
    up: (by) => change((n) => (n.step === undefined ? n : { ...n, step: n.step + by })),
    down: (by) => change((n) => (n.step === undefined ? n : { ...n, step: n.step - by })),
    octave: (by) =>
      change((n) =>
        n.key === undefined ? { ...n, octave: n.octave + by } : { ...n, key: n.key + 12 * by },
      ),
    /** Upside down around its first note. */
    invert: () => {
      const first = steps()[0]?.step ?? 0
      return change((n) => (n.step === undefined ? n : { ...n, step: 2 * first - n.step, off: -n.off }))
    },
    reverse: () =>
      idea(
        {
          length,
          notes: notes.map((n) => ({ ...n, at: length - n.at - n.len })).sort((a, b) => a.at - b.at),
        },
        options,
      ),
    /** Twice as slow with 2, twice as fast with 0.5. */
    stretch: (by) => change((n) => ({ ...n, at: n.at * by, len: n.len * by }), length * by),
    /** Only the beats from `from` to `to`, for example its head. */
    take: (from, to = length) =>
      idea(
        {
          length: to - from,
          notes: notes
            .filter((n) => n.at >= from && n.at < to)
            .map((n) => ({ ...n, at: n.at - from, len: Math.min(n.len, to - n.at) })),
        },
        options,
      ),
    /** The same idea with another last note: an open end asks, the root answers. */
    end: (text) => {
      const last = Math.max(...notes.map((n) => n.at))
      return change((n) =>
        n.at === last
          ? { ...n, key: undefined, step: undefined, ...tone(String(text), n.key !== undefined) }
          : n,
      )
    },
    /** One after the other. */
    then: (...more) => {
      let at = length
      const all = [...notes]
      for (const x of more) {
        all.push(...x.notes.map((n) => ({ ...n, at: n.at + at })))
        at += x.beats
      }
      return idea({ notes: all, length: at }, options)
    },
    times: (count) =>
      idea(
        {
          length: length * count,
          notes: Array.from({ length: count }, (_, k) =>
            notes.map((n) => ({ ...n, at: n.at + k * length })),
          ).flat(),
        },
        options,
      ),
    /** Takes away every second light note, for a calmer version. */
    thin: () => {
      let k = 0
      return idea({ length, notes: notes.filter((n) => n.at % 1 === 0 || k++ % 2) }, options)
    },
    /** Waits this many beats. */
    wait: (beats) =>
      idea({ length: length + beats, notes: notes.map((n) => ({ ...n, at: n.at + beats })) }, options),
    /** Other settings: vel, gate, near, fit, loop, transpose, from. */
    with: (more) => idea({ notes, length }, { ...options, ...more }),
  })
}

/** "x--x--x-" as hits in beats. Spaces are only for the eye. One bar can have 4, 8, 12 or 16 signs. */
function rhythm(text, beats) {
  if (text === 'hold') return null
  return evenly(text).map((bar) => {
    const signs = bar.replace(/\s+/g, ''),
      step = beats / signs.length,
      hits = []
    if (/[^xXo.\-]/.test(signs))
      throw Error(
        `The rhythm "${text}" may only hold x, X (loud), o (soft), - (keep on) and . (silence).`,
      )
    ;[...signs].forEach((c, i) => {
      if (c === '-' && hits.length) hits.at(-1).len += step
      else if (/[xXo]/.test(c))
        hits.push({ at: i * step, len: step, vel: c === 'X' ? 1.15 : c === 'o' ? 0.6 : 1 })
    })
    return hits
  })
}
const eachBar = (section, bars, fn) => {
  const out = []
  for (let b = 0; b < section.bars; b++)
    for (const hit of bars[b % bars.length])
      out.push(...fn({ ...hit, at: b * section.meter + hit.at }, b))
  return out
}
/** Chords in a rhythm, or "hold" for one long tone each. */
export function chords(
  text = 'hold',
  { vel = 0.7, gate = 0.95, strum = 0, notes = 4, near = 62, root = true, open = false } = {},
) {
  return (section) => {
    const voiced = section.chords.map(
      (c) => (section.hand.last = voicing(c, section.hand.last, { notes, near, root, open })),
    )
    const play = (hit, i) =>
      voiced[i].map((key, k) => ({
        at: hit.at,
        len: hit.len * gate,
        key,
        vel: vel * hit.vel * (k === voiced[i].length - 1 ? 1.06 : 0.95),
        late: (k * strum) / 1000,
      }))
    const bars = rhythm(text, section.meter)
    if (!bars) return section.chords.flatMap((c, i) => play({ at: c.at, len: c.len, vel: 1 }, i))
    return eachBar(section, bars, (hit) => {
      const i = section.indexAt(hit.at)
      return play(
        { ...hit, len: Math.min(hit.len, section.chords[i].at + section.chords[i].len - hit.at) },
        i,
      )
    })
  }
}
/**
 * One tone of the chord after the other: "1 3 5 3" are its tones from below, higher numbers go on
 * in the next octave. "up", "down" and "updown" write the row by themselves.
 */
export function arp(
  text = 'up',
  { vel = 0.62, gate = 0.9, step = 0.25, notes = 4, near = 64, root = true, open = false } = {},
) {
  return (section) => {
    const rows = { up: '1 2 3 4', down: '4 3 2 1', updown: '1 2 3 4 5 4 3 2' }
    const signs = evenly(rows[text] ?? text).flatMap((x) => x.split(/\s+/)),
      out = []
    const voiced = section.chords.map(
      (c) => (section.hand.last = voicing(c, section.hand.last, { notes, near, root, open })),
    )
    for (let i = 0, at = 0; at < section.beats - 1e-6; i++, at = i * step) {
      const sign = signs[i % signs.length],
        keys = voiced[section.indexAt(at)]
      if (sign === '-' && out.length) out.at(-1).len += step * gate
      else if (sign !== '.' && sign !== '-') {
        const [, number, mark] = /^(\d+)([!?]?)$/.exec(sign) ?? []
        if (!number) throw Error(`The row "${text}" may only hold numbers from 1, - and .`)
        const k = Number(number) - 1
        out.push({
          at,
          len: step * gate,
          key: keys[k % keys.length] + 12 * Math.floor(k / keys.length),
          vel: vel * (mark === '!' ? 1.2 : mark === '?' ? 0.75 : at % 1 === 0 ? 1.08 : 0.94),
        })
      }
    }
    return out
  }
}
/**
 * A bass line: 1 is the root, 3 5 7 8 are tones of the chord, `a` leads into the next chord, `-`
 * keeps on and `.` is silence. "1 . . 1 . 5 8 a" is one bar. Several bars take turns.
 */
export function bass(text = '1 - - -', { vel = 0.82, gate = 0.92, near = 33 } = {}) {
  return (section) => {
    const bars = evenly(text).map((x) => x.split(/\s+/)),
      out = []
    const rootOf = (c) => {
      const low = near - 3
      return low + ((((c.bass - low) % 12) + 12) % 12)
    }
    for (let b = 0; b < section.bars; b++) {
      const signs = bars[b % bars.length],
        step = section.meter / signs.length
      signs.forEach((raw, i) => {
        const at = b * section.meter + i * step,
          mark = /[!?]$/.exec(raw)?.[0],
          sign = raw.replace(/[!?]$/, '')
        if (sign === '.') return
        if (sign === '-') {
          if (out.length) out.at(-1).len += step
          return
        }
        const c = section.chords[section.indexAt(at)],
          root = rootOf(c),
          kind = (...want) => c.tones.find((t) => want.includes(t))
        let key
        if (sign === 'a') {
          const next = section.chords[section.indexAt(at) + 1] ?? section.after ?? section.chords[0],
            goal = rootOf(next),
            from = out.at(-1)?.key ?? root
          key = goal + (from > goal ? 1 : from < goal ? -1 : section.rnd() < 0.5 ? 2 : -1)
        } else {
          const tones = {
            1: 0,
            3: kind(3, 4) ?? kind(5, 2) ?? 7,
            5: kind(6, 7, 8) ?? 7,
            6: 9,
            7: kind(9, 10, 11) ?? 12,
            8: 12,
            9: 14,
          }
          if (tones[sign] === undefined)
            throw Error(`The bass line "${text}" may only hold 1 3 5 6 7 8 9, a, - and .`)
          key = root + tones[sign]
          if (c.bass !== c.root && sign !== '1' && sign !== '8')
            key = root + ((((c.root + tones[sign] - c.bass) % 12) + 12) % 12)
        }
        out.push({
          at,
          len: step,
          key,
          vel:
            vel * (mark === '!' ? 1.18 : mark === '?' ? 0.72 : at % section.meter === 0 ? 1.05 : 0.95),
        })
      })
    }
    for (const n of out) n.len *= gate
    return out
  }
}

// ---------------------------------------------------------------- drums

/** One or two bars of each style. x is a hit, X a loud one, o a soft one. */
export const grooves = {
  lofi: {
    kick: 'x... ..x. ..x. .... | x... ..x. .x.. ..o.',
    snare: '.... x... .... x... | .... x..o .... x...',
    hat: 'x.o. x.o. x.oo x.o.',
  },
  boombap: {
    kick: 'x..x .... ..x. .... | x..x ..x. ..x. .o..',
    snare: '.... X... .... X..o',
    hat: 'x.x. x.x. x.x. x.xo',
    open: '.... .... .... .... | .... .... .... ..x.',
  },
  house: {
    kick: 'X... X... X... X...',
    clap: '.... x... .... x...',
    hat: '.oo. .oo. .oo. .oox',
    open: '..x. ..x. ..x. ..x.',
  },
  techno: {
    kick: 'X... X... X... X...',
    rim: '.... ..x. .... .x..',
    hat: 'o.x. o.x. o.x. oxx.',
    clap: '.... x... .... x...',
  },
  synthwave: {
    kick: 'X... .... X... .... | X... .... X.x. ....',
    snare: '.... X... .... X...',
    hat: 'x.o. x.o. x.o. x.oo',
  },
  rock: {
    kick: 'X... ..x. x... .... | X... ..x. x.x. ....',
    snare: '.... X... .... X...',
    hat: 'x.o. x.o. x.o. x.o.',
  },
  half: {
    kick: 'X... .... ..x. .... | X..x .... .... ..x.',
    snare: '.... .... X... ....',
    hat: 'x.o. x.o. x.o. x.oo',
  },
  dnb: {
    kick: 'X... .... ..X. .... | X... .... ..X. ..o.',
    snare: '.... X..o .o.. X..o',
    hat: 'x.o. x.o. x.o. x.o.',
  },
  trap: {
    kick: 'X... ...x ..x. .... | X... .... ..x. .x..',
    snare: '.... .... X... ....',
    hat: 'x.x. x.x. x.xx x.x. | x.x. xxx. x.x. xxxx',
  },
  bossa: {
    kick: 'x..o x..o x..o x..o',
    rim: 'x..x ..x. .... x... | ..x. ..x. .x.. x...',
    shaker: 'x.o. x.o. x.o. x.o.',
  },
  shuffle: { kick: 'x.. ... x.. ..o', snare: '... x.. ... x..', hat: 'x.o x.o x.o x.o' },
  waltz: { kick: 'x... .... ....', snare: '.... o... o...', hat: 'x.o. x.o. x.o.' },
  march: { kick: 'X... .... x... ....', snare: 'x..o x.oo x..o xxxx' },
  brush: { kick: 'o... .... o... ....', snare: '..o. x..o ..o. x...', ride: 'x... x..o x... x..o' },
  chip: {
    kick: 'X... ..x. X... .... | X... ..x. X.x. ....',
    snare: '.... X... .... X... | .... X... .... X.xx',
    hat: 'x.x. x.x. x.x. x.x.',
  },
  pulse: { kick: 'x... .... .... ....', shaker: 'o.o. o.o. o.o. o.o.' },
}
const fills = {
  small: [
    { snare: '.... .... .... ..xx' },
    { snare: '.... .... ..o. x.xx' },
    { kick: '.... .... .... x...', snare: '.... .... .... .oxx' },
  ],
  big: [
    { snare: '.... .... xxxx ....', high: '.... .... .... xx..', low: '.... .... .... ..xX' },
    { snare: '.... x..x ..x. ....', mid: '.... .... .... xx..', low: '.... .... .... ..xx' },
    { high: '.... .... xx.. ....', mid: '.... .... ..xx ....', low: '.... .... .... xxxX' },
  ],
}
/**
 * Drums from one line for each drum, or from a groove by name. The last bar gets a `fill` ("small",
 * "big" or false), every fourth bar changes a little, and `crash: true` marks the start.
 */
export function drums(
  pattern,
  { fill = 'small', crash = false, vel = 0.8, vary = true, without = [] } = {},
) {
  let lines = pattern
  if (typeof pattern === 'string') {
    lines = grooves[pattern]
    if (!lines)
      throw Error(`There is no groove "${pattern}". Grooves: ${Object.keys(grooves).join(', ')}`)
  }
  return (section) => {
    const out = [],
      { meter, rnd } = section
    const strong = (at) => (at % 1 === 0 ? 1 : at % 0.5 === 0 ? 0.88 : 0.78)
    for (const [drum, text] of Object.entries(lines)) {
      if (without.includes(drum) || !text) continue
      const bars = rhythm(text, meter),
        soft = /hat|shaker|ride|tamb/.test(drum)
      for (let b = 0; b < section.bars; b++)
        for (const hit of bars[b % bars.length]) {
          if (vary && soft && b % 4 === 3 && hit.at % 0.5 && rnd() < 0.4) continue
          out.push({
            at: b * meter + hit.at,
            len: hit.len,
            drum,
            vel: vel * hit.vel * (soft ? strong(hit.at) * 0.9 : 1),
          })
        }
      if (vary && drum === 'kick' && section.bars > 3)
        for (let b = 3; b < section.bars; b += 4)
          if (rnd() < 0.6) out.push({ at: b * meter + meter - 0.5, len: 0.25, drum, vel: vel * 0.62 })
    }
    if (fill && fills[fill] && meter === 4) {
      const chosen = rnd.pick(fills[fill]),
        start =
          (section.bars - 1) * meter +
          (fill === 'big' ? (chosen.snare?.startsWith('.... x') ? 1 : 2) : 2.5)
      for (let i = out.length - 1; i >= 0; i--)
        if (out[i].at >= start && !/kick/.test(out[i].drum)) out.splice(i, 1)
      for (const [drum, text] of Object.entries(chosen))
        for (const hit of rhythm(text, meter)[0])
          out.push({
            at: (section.bars - 1) * meter + hit.at,
            len: hit.len,
            drum,
            vel: vel * hit.vel * (0.72 + 0.3 * (hit.at / meter)),
          })
    }
    if (crash) out.push({ at: 0, len: meter, drum: 'crash', vel: vel * 0.85 })
    return out
  }
}

/** One tone, for hits, drones and effects. `beat` counts from the start of the section. */
export const hit =
  ({ beat = 0, len = 1, key = 60, vel = 0.8, drum } = {}) =>
  () => [{ at: beat, len, key: typeof key === 'string' ? keyOf(key) : key, vel, drum }]
/** A sound that grows and ends exactly where the section ends. */
export const rise =
  (beats = 4, { key = 60, vel = 0.8, drum } = {}) =>
  (section) => [
    {
      at: section.beats - beats,
      len: beats,
      key: typeof key === 'string' ? keyOf(key) : key,
      vel,
      drum,
    },
  ]
/** The same part, but only in these bars, counted from 1. */
export const only = (from, to, part) => (section) =>
  part(section).filter(
    (n) => n.at >= (from - 1) * section.meter - 1e-6 && n.at < to * section.meter - 1e-6,
  )
