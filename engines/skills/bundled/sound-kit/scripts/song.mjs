/*
 * From a score to a finished mix. The score says which tracks play what in each section. The notes
 * get their time and strength here, every track is calculated in a thread of its own, and the mix
 * is balanced by measured loudness, because nobody listens on the way.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { availableParallelism } from 'node:os'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import * as dsp from './dsp.mjs'
import { drum, instruments, kitBanks, kitNames } from './instruments.mjs'
import { balance } from './measure.mjs'
import { prepare, ready, sampled } from './samples.mjs'
import * as theory from './theory.mjs'

const { rate, clamp, gain, hertz, pair, random } = dsp
const round = Math.round

/** How loud each kind of track stands under the whole mix, in LU. */
const roles = { lead: -4.5, keys: -8, bells: -9.5, bass: -9, drums: -7.5, pad: -13, air: -15, dust: -27 }
const loose = { lead: 9, keys: 7, bells: 6, bass: 5, drums: 3, pad: 12, air: 0, dust: 0 }

/** Loads the user's file. A slip in its JavaScript is told with the line, as Node itself shows it. */
export async function bring(file, words) {
  try {
    const made = await import(pathToFileURL(file).href + '?' + fs.statSync(file).mtimeMs)
    return typeof made.default === 'function' ? made.default(words) : made.default
  } catch (e) {
    const told = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).stderr ?? ''
    if (e instanceof SyntaxError && told)
      throw Error('The JavaScript of the file has a mistake.\n' + told.split('\n    at ')[0].trim())
    const at = e.stack?.match(/\?[\d.]+:(\d+):\d+/)?.[1]
    throw Error(e.message + (at ? ` (${file.split(/[\\/]/).pop()}, line ${at})` : ''))
  }
}

export async function load(file) {
  const score = await bring(file, { ...theory })
  if (!score || typeof score !== 'object')
    throw Error('The file has to export the score: export default (m) => ({ ... })')
  return score
}

/** Turns the score into tracks with notes in seconds. Everything by chance has a fixed seed. */
export function compose(score) {
  const { bpm = 90, seed = 1, loop = false } = score,
    meter = score.meter ?? 4
  const wrong = (text) => {
    throw Error(text)
  }
  if (!(bpm >= 30 && bpm <= 260)) wrong('`bpm` has to be a number from 30 to 260.')
  if (!score.form?.length)
    wrong('The score needs `form`: a list of sections with name, bars, chords and play.')
  if (!score.tracks || !Object.keys(score.tracks).length)
    wrong('The score needs `tracks`, for example { keys: { play: "epiano" } }.')
  const main = theory.keyFrom(score.key ?? 'C major')

  // The clock: a table from beats to seconds, so that a section can have its own speed.
  let start = 0
  const parts = score.form.map((s, i) => {
    if (!(s.bars > 0)) wrong(`Section ${i + 1} needs \`bars\`.`)
    const beats = s.bars * meter
    const part = {
      index: i,
      name: s.name ?? `Part ${i + 1}`,
      start,
      bars: s.bars,
      beats,
      meter,
      bpm: s.bpm ?? bpm,
      slow: s.slow,
      energy: dsp.path(s.energy ?? 0.6),
      key: s.key ? theory.keyFrom(s.key) : main,
      chords: theory.progression(s.chords ?? score.chords ?? '', s.bars, meter),
      level: s.level ?? 0,
      play: s.play ?? {},
    }
    start += beats
    return part
  })
  const beats = start,
    grid = 24,
    clock = new Float64Array(beats * grid + 1)
  for (let i = 0; i < beats * grid; i++) {
    const at = i / grid,
      s = parts.findLast((x) => at >= x.start)
    let speed = s.bpm
    if (s.slow) {
      const { bars = Math.min(2, s.bars), to = 0.72 } =
          typeof s.slow === 'number' ? { to: s.slow } : s.slow,
        u = (at - (s.start + s.beats - bars * meter)) / (bars * meter)
      if (u > 0) speed *= 1 + (to - 1) * u
    }
    clock[i + 1] = clock[i] + 60 / speed / grid
  }
  if (loop && parts.some((s) => s.slow))
    wrong('A loop can not slow down at the end. Remove `slow` or `loop`.')
  const seconds = (beat) => {
    const x = clamp(beat * grid, 0, clock.length - 1),
      i = Math.floor(x)
    return i >= clock.length - 1 ? clock.at(-1) : clock[i] + (clock[i + 1] - clock[i]) * (x - i)
  }
  const half = score.swingStep ?? 0.25,
    swing = clamp(score.swing ?? 0.5, 0.5, 0.75)
  const swung = (beat) => {
    const two = half * 2,
      x = beat % two
    return beat - x + (x < half ? x * swing * 2 : swing * two + (x - half) * (1 - swing) * 2)
  }

  const tracks = Object.entries(score.tracks).map(([name, own]) => {
    const kit = own.kit
    if (kit && !kitNames.includes(kit))
      wrong(`Track "${name}": there is no drum kit "${kit}". Kits: ${kitNames.join(', ')}`)
    const plays = own.play,
      instrument = kit
        ? { role: 'drums', room: 0.12, midi: 0, range: [0, 127], bank: kitBanks[kit] }
        : instruments[plays]
    if (!instrument)
      wrong(
        `Track "${name}": there is no instrument "${plays}". Instruments: ${Object.keys(instruments).join(', ')}`,
      )
    return {
      name,
      own,
      kit,
      plays: kit ? 'drums' : plays,
      instrument,
      role: own.role ?? instrument.role,
      notes: [],
      hand: {},
    }
  })
  for (const s of parts)
    for (const name of Object.keys(s.play))
      if (!score.tracks[name]) wrong(`Section "${s.name}" plays "${name}", but there is no such track.`)

  for (const track of tracks) {
    const { own, role } = track,
      drift = own.tight || track.instrument.dry ? 0 : (own.loose ?? loose[role] ?? 5) / 1000
    let sway = 0
    for (const s of parts) {
      let list = s.play[track.name]
      if (!list) continue
      if (!Array.isArray(list)) list = [list]
      const rnd = random(`${seed} ${track.name} ${s.index}`)
      const indexAt = (at) =>
        Math.max(
          0,
          s.chords.findLastIndex((c) => at >= c.at - 1e-6),
        )
      const section = {
        ...s,
        hand: track.hand,
        rnd,
        indexAt,
        after: parts[s.index + 1]?.chords[0] ?? (loop ? parts[0].chords[0] : undefined),
        keyAt: () => s.key,
        /** The closest tone of the chord that sounds at this moment. */
        nearest: (at, key) => {
          const c = s.chords[indexAt(at)],
            fits = (k) => c.tones.some((t) => (c.root + t - k) % 12 === 0)
          for (let d = 0; d < 6; d++) {
            if (fits(key - d)) return key - d
            if (fits(key + d)) return key + d
          }
          return key
        },
      }
      const notes = list.flatMap((part) => {
        if (typeof part === 'string') part = theory.motif(part, { beats: meter })
        if (typeof part !== 'function')
          wrong(
            `Section "${s.name}", track "${track.name}": a part is made with m.motif, m.chords, m.arp, m.bass, m.drums, m.hit or m.rise.`,
          )
        return part(section)
      })
      for (const n of notes) {
        if (n.at < -1e-6 || n.at >= s.beats - 1e-6 || !(n.len > 0)) continue
        const energy = s.energy(n.at / s.beats),
          at = s.start + swung(n.at)
        // Players drift together for a while and do not jump about at random.
        sway = sway * 0.7 + rnd.near(drift) * 0.7
        const from = seconds(at),
          t = Math.max(0, from + sway + (n.late ?? 0) + (own.late ?? 0) / 1000),
          end = seconds(Math.min(beats, s.start + n.at + n.len))
        const vel = clamp(
          n.vel * (0.7 + 0.42 * energy) * (1 + rnd.near(own.tight ? 0.01 : 0.05)),
          0.05,
          1,
        )
        track.notes.push({
          t,
          d: Math.max(0.03, end - from),
          beat: s.start + n.at,
          len: n.len,
          key: n.key === undefined ? undefined : n.key + 12 * (own.octave ?? 0),
          drum: n.drum,
          vel,
          open: (0.66 + 0.56 * energy) * (own.open ?? 1),
          level: s.level,
          slide: n.slide,
          section: s.index,
        })
      }
    }
    track.notes.sort((a, b) => a.t - b.t || (a.key ?? 0) - (b.key ?? 0))
    // One voice can only sing one note. The next one ends the last.
    if (role === 'lead' || role === 'bass' || own.single)
      track.notes.forEach((n, i, all) => {
        const next = all.slice(i + 1, i + 6).find((x) => x.t > n.t + 0.03)
        if (!next) return
        if (n.t + n.d > next.t - 0.005) {
          n.d = Math.max(0.03, next.t - n.t)
          if (next.slide || own.glide) next.from = n.key
        }
      })
  }
  const length = seconds(beats)
  return {
    score,
    title: score.title ?? 'Untitled',
    loop,
    bpm,
    meter,
    key: main,
    beats,
    length,
    seconds,
    sections: parts.map((s) => ({
      name: s.name,
      from: seconds(s.start),
      to: seconds(s.start + s.beats),
      start: s.start,
      beats: s.beats,
      bars: s.bars,
      bpm: s.bpm,
      energy: s.energy(0.5),
      key: s.key,
      chords: s.chords,
    })),
    tracks,
    kicks: [
      ...new Set(
        tracks
          .filter((t) => t.kit && !['orchestra', 'brush'].includes(t.kit))
          .flatMap((t) => t.notes.filter((n) => n.drum === 'kick').map((n) => n.t)),
      ),
    ].sort((a, b) => a - b),
  }
}

// ---------------------------------------------------------------- one track

const TAIL = 7
/** All notes of one track with its own effects. A loop keeps its tail for the fold. */
export function renderTrack(song, track) {
  const { own, instrument, role, notes } = track,
    total = round((song.length + TAIL) * rate),
    out = pair(total),
    seed = song.score.seed ?? 1
  const place = clamp(own.pan ?? 0, -1, 1),
    left = Math.sqrt(1 - Math.max(0, place)),
    right = Math.sqrt(1 + Math.min(0, place)),
    known = new Map()
  const settings = { ...own }
  for (const name of ['play', 'kit', 'octave', 'open', 'late', 'pan', 'level']) delete settings[name]
  const bank = own.synth ? null : instrument.bank,
    recorded = bank && ready(bank),
    levels = new Map()
  /** One stroke. All drums get the same strength first, so that the table below can balance them. */
  const hitOf = (name, note) => {
    const kit = own.kit ?? 'studio',
      make = (n) => {
        const x =
          recorded && drumKeys[name] && name !== 'swell'
            ? sampled(bank, { ...n, key: drumKeys[name], free: true })
            : drum(kit, name)(n)
        return Array.isArray(x) ? x : [x, x]
      }
    if (!levels.has(name))
      levels.set(name, strength(make({ ...note, vel: 0.85, len: 0.5, rnd: random('level' + name) })))
    const by = 0.5 / levels.get(name)
    return make(note).map((x) => x.map((v) => v * by))
  }
  if (role === 'dust') {
    // One long bed. For a loop its two ends lie over each other.
    const over = 1.5,
      len = song.length + (song.loop ? over : 2),
      x = instrument.play({
        ...settings,
        hz: 261.6,
        key: 60,
        vel: 0.8,
        len,
        open: 1,
        rnd: random(seed + track.name),
      }),
      n = round(over * rate),
      end = round(len * rate)
    x.forEach((s, side) => {
      for (let i = 0; i < Math.min(s.length, total); i++)
        out[side][i] = s[i] * Math.sqrt(clamp(Math.min(i, end - i) / n, 0, 1))
    })
  } else
    notes.forEach((n, i) => {
      const hz = hertz(n.key ?? 60)
      let sound
      const name =
        n.drum && `${n.drum} ${round(n.vel * 7)} ${n.drum === 'swell' ? n.d.toFixed(2) : ''} ${i % 3}`
      if (name && known.has(name)) sound = known.get(name)
      else {
        const rnd = random(`${seed} ${track.name} ${name ?? i}`),
          vel = name ? round(n.vel * 7) / 7 : n.vel,
          note = {
            ...settings,
            hz,
            key: n.key ?? 60,
            vel,
            len: n.d,
            open: n.open,
            rnd,
            from: n.from === undefined ? undefined : hertz(n.from),
          }
        if (n.drum) sound = hitOf(n.drum, note)
        else if (recorded)
          sound = sampled(
            instrument.quick && n.d < 0.34 && ready(instrument.quick) ? instrument.quick : bank,
            { swell: instrument.swell, free: instrument.free, release: instrument.release, ...note },
          )
        else sound = instrument.play(note)
        if (!Array.isArray(sound)) sound = [sound, sound]
        if (name) known.set(name, sound)
      }
      const at = round(n.t * rate),
        level = gain(24 * Math.log10(n.vel) + n.level) * 0.5,
        spot = n.drum ? (drumSpot[n.drum] ?? 0) : 0,
        l = level * left * Math.sqrt(1 - Math.max(0, spot)) * (drumLevel[n.drum] ?? 1),
        r = level * right * Math.sqrt(1 + Math.min(0, spot)) * (drumLevel[n.drum] ?? 1),
        end = Math.min(sound[0].length, total - at)
      for (let k = 0; k < end; k++) {
        out[0][at + k] += sound[0][k] * l
        out[1][at + k] += sound[1][k] * r
      }
    })

  let sound = out
  const beat = 60 / song.bpm,
    use = (name) => own[name] ?? instrument[name]
  const low = own.low ?? instrument.cut ?? (role === 'drums' ? 28 : 90)
  if (role !== 'dust') dsp.eq(sound, 'high', low, 0.7)
  if (own.bits) sound = dsp.crush(sound, typeof own.bits === 'number' ? { bits: own.bits } : own.bits)
  if (own.drive) sound = dsp.drive(sound, own.drive)
  for (const [hz, boost, q = 0.9] of own.eq ?? []) dsp.eq(sound, 'peak', hz, q, boost)
  const high = own.high ?? instrument.high ?? (track.kit === 'chip' ? 12000 : 0)
  if (high) dsp.eq(dsp.eq(sound, 'low', high, 0.6), 'low', high * 1.3, 0.7)
  if (role === 'drums' && track.kit && track.kit !== 'chip') sound = glued(sound)
  if (use('chorus')) sound = dsp.chorus(sound, use('chorus'))
  if (own.phaser) sound = dsp.phaser(sound, own.phaser)
  if (use('tremolo')) {
    const speed = 1 / (beat * (song.bpm > 100 ? 1 : 0.5))
    sound.forEach((x, side) => {
      for (let i = 0; i < x.length; i++)
        x[i] *= 1 - use('tremolo') * (0.5 + 0.5 * dsp.sine((speed * i) / rate / 2 + side * 0.5))
    })
  }
  if (own.width !== undefined) sound = dsp.width(sound, own.width)
  if (own.echo) {
    const e = own.echo === true ? {} : own.echo
    sound = dsp.echo(sound, {
      time: beat * (e.beats ?? 0.75),
      feedback: e.feedback ?? 0.36,
      mix: e.mix ?? 0.26,
      dark: e.dark ?? 3000,
    })
  }
  if (song.loop) sound = dsp.folded(sound, round(song.length * rate))
  const depth = own.duck ?? (song.kicks.length ? ({ bass: 0.32, pad: 0.2, keys: 0.1 }[role] ?? 0) : 0)
  return depth ? duck(sound, song.kicks, depth, song) : sound
}
const drumSpot = {
  hat: 0.22,
  pedal: 0.22,
  open: 0.24,
  ride: -0.28,
  crash: -0.2,
  low: -0.3,
  mid: 0.05,
  high: 0.3,
  shaker: -0.35,
  tamb: 0.35,
  conga: 0.3,
  bongo: -0.3,
  rim: 0.12,
  block: 0.4,
  triangle: -0.45,
}
/** Levels of the drums next to each other, so that a kit is balanced without a mixer. */
const drumLevel = {
  kick: 1,
  snare: 0.95,
  clap: 0.72,
  rim: 0.42,
  hat: 0.27,
  pedal: 0.22,
  open: 0.32,
  ride: 0.3,
  crash: 0.55,
  shaker: 0.17,
  tamb: 0.24,
  snap: 0.5,
  low: 0.85,
  mid: 0.8,
  high: 0.76,
  conga: 0.5,
  bongo: 0.42,
  block: 0.32,
  bell: 0.36,
  triangle: 0.2,
  swell: 0.42,
}
/** The loudest 50 ms of a stroke as the ear weighs them. */
export function strength(sound) {
  const x = sound.map((s) => dsp.weighed(s)),
    n = 2400
  let best = 1e-9
  for (let at = 0; at < x[0].length; at += n / 2) {
    let sum = 0
    for (let i = at; i < Math.min(x[0].length, at + n); i++) sum += x[0][i] ** 2 + x[1][i] ** 2
    best = Math.max(best, sum / n)
  }
  return Math.sqrt(best)
}
const glued = (sound) => {
  const loud = dsp.loudness(sound).whole
  return dsp.compress(sound, { threshold: loud + 1, ratio: 2.2, attack: 0.018, release: 0.12 })
}

/** Calculates all tracks, each in its own thread. */
export async function renderTracks(file, song) {
  const banks = song.tracks
    .filter((t) => !t.own.synth && t.instrument.bank && t.notes.length)
    .flatMap((t) => [t.instrument.bank, t.instrument.quick])
    .filter(Boolean)
  song.missing = !(await prepare(banks))
  song.levels = []
  const total = song.loop ? round(song.length * rate) : round((song.length + TAIL) * rate)
  const jobs = song.tracks
    .map((track, index) => ({ index, size: track.role === 'dust' ? 1e9 : track.notes.length }))
    .filter((j) => j.size)
  jobs.sort((a, b) => b.size - a.size)
  const stems = song.tracks.map((_, i) =>
    jobs.some((j) => j.index === i)
      ? [0, 1].map(() => new Float32Array(new SharedArrayBuffer(total * 4)))
      : null,
  )
  const count = Math.min(jobs.length, Math.max(1, Math.min(10, availableParallelism() - 1)))
  await Promise.all(
    Array.from({ length: count }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { soundKit: true, file } })
      try {
        while (jobs.length) {
          const { index } = jobs.shift()
          await new Promise((ok, no) => {
            worker.removeAllListeners()
            worker.on('error', no)
            worker.on('message', (m) => {
              if (m.error) return no(Error(`Track "${song.tracks[index].name}": ${m.error}`))
              song.levels[index] = m.level
              ok()
            })
            worker.postMessage({ index, to: stems[index].map((x) => x.buffer) })
          })
        }
      } finally {
        await worker.terminate()
      }
    }),
  )
  return stems
}
if (!isMainThread && workerData?.soundKit) {
  const song = load(workerData.file).then(compose)
  parentPort.on('message', async ({ index, to }) => {
    try {
      const made = await song,
        sound = renderTrack(made, made.tracks[index])
      to.forEach((buffer, side) =>
        new Float32Array(buffer).set(sound[side].subarray(0, buffer.byteLength / 4)),
      )
      parentPort.postMessage({
        level: dsp.loudness(sound.map((x) => x.subarray(0, to[0].byteLength / 4))).whole,
      })
    } catch (e) {
      parentPort.postMessage({ error: e.message })
    }
  })
}

// ---------------------------------------------------------------- the mix

/** Bass and chords step back for a moment at each kick, so both stay clear. */
function duck(sound, kicks, depth, song) {
  const n = sound[0].length,
    hold = Math.min(0.32, (60 / song.bpm) * 0.42),
    curve = new Float32Array(n).fill(1)
  for (const t of kicks) {
    const at = round((t - 0.004) * rate),
      size = round(hold * 3 * rate)
    for (let i = 0; i < size; i++) {
      const s = i / rate,
        g = 1 - depth * Math.min(1, s / 0.004) * Math.exp(-((s / hold) ** 2) * 2.2)
      let k = at + i
      if (k < 0) continue
      if (k >= n) {
        if (!song.loop) break
        k %= n
      }
      if (g < curve[k]) curve[k] = g
    }
  }
  return sound.map((x) => x.map((v, i) => v * curve[i]))
}

/**
 * Puts the tracks together. `loudness` is the goal in LUFS. Gives the sound, what was done to it,
 * and the finished tracks if they are wanted.
 */
export function mixdown(song, stems, { keep = false } = {}) {
  const { score } = song,
    n = stems.find(Boolean)[0].length,
    dry = pair(n),
    wet = pair(n),
    done = [],
    goal = score.loudness ?? (song.loop ? -16 : -14)
  song.tracks.forEach((track, i) => {
    const sound = stems[i]
    if (!sound) return
    const { own, role, instrument } = track,
      now = song.levels[i]
    if (now <= -69) return
    const level = gain(-18 + (roles[role] ?? -9) + (own.level ?? 0) - now)
    const send = (own.room ?? instrument.room ?? 0) * (instrument.dry && own.room === undefined ? 0 : 1)
    const mine = pair(n)
    for (let s = 0; s < 2; s++)
      for (let k = 0; k < n; k++) {
        const v = sound[s][k] * level
        mine[s][k] = v
        dry[s][k] += v
        if (send) wet[s][k] += v * send
      }
    done.push({ name: track.name, sound: keep ? mine : undefined, send, loudness: now + dsp.db(level) })
  })
  // One room for everybody. The dry sound comes first, so the room lies behind it.
  const place = { decay: 1.7, size: 0.5, tone: 0.5, ...(score.room ?? {}) }
  const answer = dsp.room(place)
  let back = dsp.convolve(wet, answer)
  back = song.loop ? dsp.folded(back, n) : back.map((x) => x.subarray(0, n))
  dsp.eq(back, 'high', 210, 0.6)
  const strength = place.level ?? 1.25
  let sound = dry.map((x, s) => x.map((v, i) => v + back[s][i] * strength))

  // The two ends of a loop have to go through the last steps with their neighbours around them.
  const edge = song.loop ? Math.min(n, rate * 2) : 0
  if (edge)
    sound = sound.map((x) => {
      const y = new Float32Array(n + 2 * edge)
      y.set(x.subarray(n - edge))
      y.set(x, edge)
      y.set(x.subarray(0, edge), n + edge)
      return y
    })
  sound = finish(sound, {
    goal,
    tone: score.tone ?? 'neutral',
    tape: score.tape ?? 0,
    glue: score.glue ?? 1,
    length: n,
    seed: score.seed,
  })
  const report = sound.report
  if (edge) sound = sound.map((x) => x.slice(edge, edge + n))
  else sound = trimmed(sound, song, score.fade)
  return {
    sound,
    stems: done,
    room: keep ? back.map((x) => x.map((v) => v * strength)) : undefined,
    ...report,
  }
}
/** The last steps for any mix: tone, a gentle compressor, tape, loudness and the limiter. */
export function finish(
  sound,
  { goal = -14, tone = 'neutral', tape = 0, glue = 1, ceiling = -1.3, length, seed = 1, correct = 0.55 },
) {
  dsp.eq(sound, 'high', 26, 0.7)
  if (tape) sound = dsp.tape(sound, tape, random('tape' + seed), length)
  // The tone moves a part of the way to the average of finished music, by 5 dB at most.
  const off = balance(sound, tone),
    moved = []
  ;[63, 125, 250, 500, 1000, 2000, 4000, 8000].forEach((hz, i) => {
    const by = clamp(-off[i + 1] * correct, -5, 5)
    if (Math.abs(by) < 0.7) return
    moved.push([hz, round(by * 10) / 10])
    if (hz === 8000) dsp.eq(sound, 'highshelf', 6800, 0.6, by)
    else dsp.eq(sound, 'peak', hz, 1.1, by)
  })
  if (glue) {
    const loud = dsp.loudness(sound).whole
    sound = dsp.compress(sound, {
      threshold: loud + 2,
      ratio: 1 + 0.6 * glue,
      attack: 0.03,
      release: 0.22,
    })
  }
  let up = goal - dsp.loudness(sound).whole,
    out = sound
  for (let k = 0; k < 4; k++) {
    const g = gain(up)
    out = dsp.limit(
      sound.map((x) => x.map((v) => v * g)),
      ceiling,
    )
    const miss = goal - dsp.loudness(out).whole
    if (Math.abs(miss) < 0.12) break
    up += miss
  }
  out.report = { moved, pressed: -out.deepest }
  return out
}
/** Ends when the last sound has faded away, not after a fixed time. */
function trimmed(sound, song, fade) {
  const n = sound[0].length,
    least = round(song.length * rate)
  let end = n
  while (end > least && Math.abs(sound[0][end - 1]) + Math.abs(sound[1][end - 1]) < 0.0012) end--
  end = Math.min(n, end + round(0.12 * rate))
  const soft = round((fade ?? 0.25) * rate)
  return sound.map((x) => {
    const y = x.slice(0, end)
    for (let i = 0; i < Math.min(soft, end); i++)
      y[end - 1 - i] *= Math.sin((Math.PI / 2) * (i / soft)) ** (fade ? 1.3 : 1)
    return y
  })
}

// ---------------------------------------------------------------- MIDI

export const drumKeys = {
  kick: 36,
  snare: 38,
  rim: 37,
  clap: 39,
  hat: 42,
  pedal: 44,
  open: 46,
  ride: 51,
  crash: 49,
  low: 41,
  mid: 45,
  high: 48,
  shaker: 70,
  tamb: 54,
  snap: 39,
  conga: 63,
  bongo: 60,
  block: 76,
  bell: 56,
  triangle: 81,
  swell: 55,
}
/** The notes as a standard MIDI file, for a music program. */
export function midi(song) {
  const per = 480,
    chunk = (name, bytes) => {
      const head = Buffer.alloc(8)
      head.write(name, 'latin1')
      head.writeUInt32BE(bytes.length, 4)
      return Buffer.concat([head, bytes])
    }
  const long = (n) => {
    const out = [n & 127]
    while ((n >>= 7)) out.unshift((n & 127) | 128)
    return out
  }
  const track = (events) => {
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let last = 0
    const out = []
    for (const [tick, , bytes] of events) {
      out.push(...long(Math.max(0, tick - last)), ...bytes)
      last = Math.max(last, tick)
    }
    out.push(0, 255, 47, 0)
    return chunk('MTrk', Buffer.from(out))
  }
  const text = (kind, words) => {
    const b = [...Buffer.from(words, 'utf8')]
    return [255, kind, ...long(b.length), ...b]
  }
  const head = [[0, 0, text(3, song.title)]]
  head.push([0, 1, [255, 88, 4, song.meter, 2, 24, 8]])
  for (const s of song.sections) head.push([s.start * per, 1, text(6, s.name)])
  let speed = 0
  for (let b = 0; b < song.beats; b++) {
    const micro = round((song.seconds(b + 1) - song.seconds(b)) * 1e6)
    if (Math.abs(micro - speed) < 50) continue
    speed = micro
    head.push([b * per, 0, [255, 81, 3, (micro >> 16) & 255, (micro >> 8) & 255, micro & 255]])
  }
  const list = [track(head)]
  let channel = 0
  for (const t of song.tracks) {
    if (!t.notes.length || t.role === 'dust') continue
    const c = t.kit ? 9 : channel
    if (!t.kit) channel = (channel + 1) % 16 === 9 ? 10 : (channel + 1) % 16
    const events = [[0, 0, text(3, t.name)]]
    if (!t.kit) events.push([0, 1, [192 | c, t.instrument.midi ?? 0]])
    for (const n of t.notes) {
      const key = n.drum ? drumKeys[n.drum] : clamp(round(n.key), 0, 127),
        on = round(n.beat * per)
      events.push([on, 3, [144 | c, key, clamp(round(n.vel * 118), 1, 127)]])
      events.push([Math.max(on + 20, round((n.beat + n.len) * per) - 1), 2, [128 | c, key, 0]])
    }
    list.push(track(events))
  }
  const h = Buffer.alloc(6)
  h.writeUInt16BE(1, 0)
  h.writeUInt16BE(list.length, 2)
  h.writeUInt16BE(per, 4)
  return Buffer.concat([chunk('MThd', h), ...list])
}

/** From the file to the finished mix. */
export async function play(file, options) {
  const song = compose(await load(file)),
    stems = await renderTracks(file, song)
  return { song, ...mixdown(song, stems, options) }
}
