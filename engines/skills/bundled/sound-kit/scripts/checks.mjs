/*
 * What a listener would notice at once, found with numbers. Each finding is one CHECK line that
 * says what is wrong and what to do about it.
 */
import { note } from './browser.mjs'
import { rate } from './dsp.mjs'
import { balance, bands, levels, octaves, seam } from './measure.mjs'
import { stuck } from './speech.mjs'
import { noteName } from './theory.mjs'

const f1 = (x) => x.toFixed(1)
const list = (all, most = 4) =>
  all.slice(0, most).join(', ') + (all.length > most ? ` and ${all.length - most} more` : '')
const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')

/** Faults that no sound may have. */
function basics(name, f, { loop, sound }) {
  if (f.clipped)
    note(`${name}: ${f.clipped} values are cut off at the top. Lower the gain of its layers.`)
  if (f.truePeak > -0.5) note(`${name}: the true peak is ${f1(f.truePeak)} dB. A player can distort it.`)
  if (Math.abs(f.dc) > 0.004)
    note(`${name}: the wave does not stand on zero (${f.dc.toFixed(3)}). It will click.`)
  if (sound[1] && f.alike < -0.1)
    note(
      `${name}: left and right work against each other. On one speaker parts disappear. Use less width.`,
    )
  if (loop) {
    const s = seam(sound)
    if (s.jump > 2.5)
      note(
        `${name}: the loop jumps where it starts again (${f1(s.jump)} times the usual step). Something that lasts the whole loop does not come back to its start.`,
      )
    if (s.change > 9)
      note(
        `${name}: the loop sounds different before and after its seam (${f1(s.change)} dB). Let layers ring over the end, or start them at random times.`,
      )
  }
}

// ---------------------------------------------------------------- effects

export function checkEffect(name, effect, takes) {
  const { loop, level = 'normal' } = effect,
    first = takes[0].facts,
    say = (text) => note(`${name}: ${text}`)
  takes.forEach(({ sound, facts, pressed }, k) => {
    basics(takes.length > 1 ? `${name} take ${k + 1}` : name, facts, { loop, sound })
    if (pressed > 6)
      say(`the limiter takes away ${f1(pressed)} dB. One layer has a peak that sticks out.`)
  })
  if (!loop) {
    // How long until the sound is there. A late start feels like a slow game.
    const { sound } = takes[0],
      row = levels(sound, 0.002),
      top = Math.max(...row),
      start = row.findIndex((v) => v > top - 18) * 2
    if (start > 30 && first.seconds < 1)
      say(
        `it takes ${start} ms until something can be heard. The answer to a button should start within 10 ms.`,
      )
    const tail = row.slice(-6).reduce((a, b) => a + b, 0) / 6
    if (tail > top - 34)
      say('it is cut off at its end. Give the last layer a longer fall, or raise `length`.')
    const quiet = row.length - row.findLastIndex((v) => v > top - 40)
    if (quiet * 0.002 > 0.7 && first.seconds > 1.2)
      say(`the last ${f1(quiet * 0.002)} s are nearly silent. Shorten \`length\` or the room.`)
  }
  const all = bands(takes[0].sound),
    sum = 10 * Math.log10(all.reduce((n, x) => n + 10 ** (x / 10), 0)),
    low = 10 * Math.log10(all.slice(0, 3).reduce((n, x) => n + 10 ** (x / 10), 0))
  if (low > sum - 0.35)
    say(
      'nearly all of it lies below 180 Hz. Phones and laptops will not play it. Add a layer between 300 and 2000 Hz.',
    )
  if (first.harsh > 5 && level !== 'quiet')
    say(
      `it is sharp between 2 and 5 kHz (${f1(first.harsh)} dB over the rest). Heard often, that hurts. Lower that layer or filter it.`,
    )
  if (takes.length > 1) {
    const by = (key) => takes.map((t) => t.facts[key]),
      spread = (key) => Math.max(...by(key)) / Math.min(...by(key))
    let most = 0
    for (let a = 0; a < takes.length; a++)
      for (let b = a + 1; b < takes.length; b++) {
        const x = takes[a].sound[0],
          y = takes[b].sound[0]
        let xy = 0,
          xx = 1e-9,
          yy = 1e-9
        for (let i = 0; i < Math.min(x.length, y.length); i++) {
          xy += x[i] * y[i]
          xx += x[i] ** 2
          yy += y[i] ** 2
        }
        most = Math.max(most, xy / Math.sqrt(xx * yy))
      }
    if (most > 0.995) say('two takes are the same. Use `s.vary()` for a pitch, a time or a length.')
    if (spread('centre') > 1.9)
      say(
        `the takes are very different (brightness ${takes.map((t) => Math.round(t.facts.centre)).join(', ')} Hz). They should be one thing that happens three times.`,
      )
    if (spread('seconds') > 1.8) say('one take is much longer than another.')
  }
}
/** The set as a whole: one world, one level. */
export function checkSet(set, made) {
  const names = Object.keys(made)
  if (names.length > 3 && names.every((n) => made[n][0].facts.centre > 3500))
    note('All sounds are bright. Give the heavy things a low layer with s.thump().')
  const plain = names.filter((n) => !set.sounds[n].about)
  if (plain.length) note(`Write \`about\` for ${list(plain)}. The page shows it.`)
}

// ---------------------------------------------------------------- music

export function checkMusic({ song, sound, facts: f }) {
  const { score, tracks, sections, key, meter } = song,
    tone = score.tone ?? 'neutral',
    seconds = sound[0].length / rate
  basics(song.title, f, { loop: song.loop, sound })
  if (song.missing)
    note(
      'The recorded instruments could not be loaded, so calculated ones play. Run it again with a network.',
    )
  if (f.pressed > 6)
    note(`The limiter takes away ${f1(f.pressed)} dB. Lower \`loudness\` or the loudest drum.`)

  // Notes: range, scale, clashes
  for (const t of tracks) {
    if (t.role === 'dust') continue
    if (!t.notes.length) {
      note(`Track "${t.name}" never plays.`)
      continue
    }
    if (t.kit) continue
    const [low, high] = t.instrument.range,
      out = t.notes.filter((n) => n.key < low || n.key > high)
    if (out.length > t.notes.length * 0.02 && t.role !== 'air')
      note(
        `${out.length} notes of "${t.name}" are outside of ${noteName(low)} to ${noteName(high)}, where ${t.plays} sounds right (${list([...new Set(out.map((n) => noteName(n.key)))])}). Move \`near\` or use octave().`,
      )
    const melody = t.role === 'lead' || t.role === 'bells',
      strange = [],
      clash = []
    for (const n of t.notes) {
      const s = sections[n.section],
        beat = n.beat - s.start,
        chord =
          s.chords[
            Math.max(
              0,
              s.chords.findLastIndex((c) => beat >= c.at - 1e-6),
            )
          ],
        scale = s.key.scale.map((x) => (x + s.key.root) % 12),
        tones = chord.tones.map((x) => (x + chord.root) % 12),
        pc = ((n.key % 12) + 12) % 12,
        where = `${noteName(n.key)} over ${chord.name} in "${s.name}" bar ${Math.floor(beat / meter) + 1}`
      if (!scale.includes(pc) && !tones.includes(pc)) strange.push(where)
      if (melody && n.len >= 1 && !tones.includes(pc) && tones.includes((pc + 11) % 12))
        clash.push(where)
    }
    if (strange.length > Math.max(1, t.notes.length * 0.06) && t.role !== 'bass')
      note(
        `"${t.name}" has notes that belong neither to ${key.name} nor to the chord: ${list(strange)}.`,
      )
    if (clash.length)
      note(
        `Long notes of "${t.name}" rub against the chord, a half step above one of its tones: ${list(clash)}. Make them short, or move them.`,
      )
  }

  // Form: copies, one-bar loops, contrast
  const sign = (from, to, base) =>
    tracks
      .map((t) =>
        t.notes
          .filter((n) => n.beat >= from - 1e-6 && n.beat < to - 1e-6)
          .map((n) => `${(n.beat - base).toFixed(2)}:${n.key ?? n.drum}`)
          .join(),
      )
      .join('|')
  const seen = new Map()
  sections.forEach((s) => {
    const all = sign(s.start, s.start + s.beats, s.start)
    if (seen.has(all))
      note(
        `"${s.name}" is an exact copy of "${seen.get(all)}". Change at least two things: a second voice, another bass line, a new ending.`,
      )
    else seen.set(all, s.name)
    let run = 1,
      most = 1
    const melodic = tracks.filter((t) => t.role !== 'dust')
    for (let b = 1; b < s.bars; b++) {
      const same = melodic.every((t) => {
        const bar = (k) =>
          t.notes
            .filter(
              (n) => n.beat >= s.start + k * meter - 1e-6 && n.beat < s.start + (k + 1) * meter - 1e-6,
            )
            .map((n) => `${(n.beat - k * meter).toFixed(2)}:${n.key ?? n.drum}`)
            .join()
        return bar(b) === bar(b - 1)
      })
      run = same ? run + 1 : 1
      most = Math.max(most, run)
    }
    if (most > 3)
      note(
        `In "${s.name}" the same bar comes ${most} times in a row. Change something every two to four bars.`,
      )
    if (s.bars > 16) note(`"${s.name}" is ${s.bars} bars long without a new part. Split it.`)
  })
  if (sections.length < 3 && seconds > 45)
    note(
      `${clock(seconds)} with ${sections.length} section${sections.length > 1 ? 's' : ''}. Plan at least three: something returns, something is different.`,
    )
  const at = (s) => {
    const part = f.momentary.slice(
        Math.ceil(s.from * 10),
        Math.max(Math.ceil(s.from * 10) + 1, Math.floor(s.to * 10) - 4),
      ),
      power = part.reduce((n, x) => n + 10 ** (x / 10), 0) / Math.max(1, part.length)
    return 10 * Math.log10(power + 1e-9)
  }
  const loud = sections.map(at)
  if (sections.length > 2 && Math.max(...loud) - Math.min(...loud) < (song.loop ? 0.8 : 2.2))
    note(
      `All sections are equally loud (${loud.map((x) => x.toFixed(0)).join(', ')} LUFS). Let one of them breathe: fewer tracks, a lower \`energy\`, \`level: -3\`.`,
    )
  const voices = sections.map(
    (s, i) => tracks.filter((t) => t.role !== 'dust' && t.notes.some((n) => n.section === i)).length,
  )
  if (sections.length > 2 && new Set(voices).size === 1)
    note(
      `Every section has ${voices[0]} tracks. Bring instruments in one after the other, and send some away.`,
    )
  if (!song.loop) {
    const last = sections.at(-1),
      end = last.chords.at(-1)
    if (end.root !== last.key.root)
      note(
        `The piece ends on ${end.name} and not on its home chord. Say in the text that this is meant, or end on ${noteName(last.key.root).slice(0, -1)}.`,
      )
    const lead = tracks.filter(
      (t) => t.role === 'lead' && t.notes.some((n) => n.section === sections.length - 1),
    )
    if (lead.length && !lead.some((t) => t.notes.at(-1).len >= 2))
      note('The last note of the melody is short. Let it ring.')
  }

  // Mix
  const off = balance(sound, tone)
  off.forEach((v, i) => {
    if (i === 0 || i === 9) return
    const at = octaves[i] >= 1000 ? octaves[i] / 1000 + ' kHz' : Math.round(octaves[i]) + ' Hz'
    if (v > 7)
      note(
        `Too much around ${at} (${f1(v)} dB over finished music). ${i < 4 ? 'Fewer low instruments at the same time, or `low` on the chords.' : 'Use `high` on the brightest track, or tone: "warm".'}`,
      )
    // A quiet piece without drums may leave the outer octaves empty.
    if (v < (tone === 'acoustic' && (i < 3 || i > 6) ? -14 : -9))
      note(
        `Little around ${at} (${f1(-v)} dB under finished music). ${i < 3 ? 'A bass line or a kick is missing.' : i > 6 ? 'Hats, a shaker, strings or `bright` would open it.' : 'The middle is empty: add chords between C3 and C5.'}`,
      )
  })
  if (f.harsh > 1.5)
    note(
      `Sharp between 2 and 5 kHz (${f1(f.harsh)} dB). Use \`eq: [[3200, -3]]\` on the loudest bright track.`,
    )
  if (f.loudness < -20 && !score.loudness) note(`It is quiet: ${f1(f.loudness)} LUFS.`)
  // Two voices at the same height hide each other.
  const heights = tracks
    .filter((t) => !t.kit && ['lead', 'keys', 'bells'].includes(t.role) && t.notes.length > 12)
    .map((t) => ({ name: t.name, role: t.role, keys: t.notes.map((n) => n.key).sort((a, b) => a - b) }))
    .map((t) => ({ ...t, middle: t.keys[t.keys.length >> 1] }))
  for (const a of heights)
    for (const b of heights)
      if (a.role === 'lead' && b.role === 'keys' && Math.abs(a.middle - b.middle) < 3)
        note(
          `"${a.name}" and "${b.name}" lie at the same height (around ${noteName(a.middle)}). Move the chords down or the melody up, by about an octave.`,
        )
  // Silence in the middle
  let run = 0
  f.momentary.forEach((v, i) => {
    run = v < -52 ? run + 1 : 0
    if (run === 15 && i * 0.1 < seconds - 3) note(`Silence around ${clock(i * 0.1)}.`)
  })
}

// ---------------------------------------------------------------- speech

/** Most people speak within these, in words (Vietnamese: syllables) per minute. */
const speeds = { en: [115, 185], vi: [150, 290], de: [100, 165], fr: [125, 215], es: [125, 215] }
/** The voices follow a new speed by only two thirds, so the step has to be larger. */
const other = (now, by) => Math.max(0.6, Math.min(1.6, now * by ** 1.5)).toFixed(2)
export function checkSpeech({ script, sound, lines, rests, facts: f }) {
  const language = script.language.slice(0, 2),
    [slow, fast] = speeds[language] ?? [100, 220],
    unit = language === 'vi' ? 'syllables' : 'words',
    where = (l) =>
      `Sentence ${lines.indexOf(l) + 1} ("${l.text.length > 38 ? l.text.slice(0, 36) + '…' : l.text}")`,
    pace = (l) => l.words / ((l.to - l.from) / 60)
  basics(script.title, f, { sound })
  if (Math.abs(f.loudness + 16) > 1)
    note(`The loudness is ${f1(f.loudness)} LUFS. Podcasts want -16, within 1.`)
  for (const v of script.voices) {
    const mine = lines.filter((l) => l.voice === v.name)
    if (!mine.length) {
      note(`${v.name} never speaks.`)
      continue
    }
    const speed =
      mine.reduce((n, l) => n + l.words, 0) / (mine.reduce((n, l) => n + l.to - l.from, 0) / 60)
    if (mine.length > 2 && speed > fast)
      note(
        `${v.name} speaks ${Math.round(speed)} ${unit} per minute. Over ${fast} is hard to follow. Write: voice ${v.name}: ${v.id}, speed ${other(v.speed, (fast * 0.92) / speed)}`,
      )
    if (mine.length > 2 && speed < slow)
      note(
        `${v.name} speaks ${Math.round(speed)} ${unit} per minute. Under ${slow} sounds tired. Write: voice ${v.name}: ${v.id}, speed ${other(v.speed, (slow * 1.12) / speed)}`,
      )
    const all = mine
        .filter((l) => l.words > 4)
        .map(pace)
        .sort((a, b) => a - b),
      middle = all[all.length >> 1]
    for (const l of mine)
      if (l.words > 4 && middle && (pace(l) > middle * 1.45 || pace(l) < middle * 0.6))
        note(
          `${where(l)} is read much ${pace(l) > middle ? 'faster' : 'slower'} than the rest. Read it again: sound.mjs speak DIR --again ${lines.indexOf(l) + 1}`,
        )
  }
  for (const l of lines) {
    if (l.held > stuck)
      note(
        `${where(l)} takes ${f1(l.to - l.from)} s, because ${l.voice.name} gets stuck in it. Some voices can not say a single word. Join it to its neighbour, or give it to another voice.`,
      )
    if (l.cut > -14)
      note(
        `${where(l)} seems to be cut off at its end. Read it again: sound.mjs speak DIR --again ${lines.indexOf(l) + 1}`,
      )
    if (l.words > (language === 'vi' ? 45 : 34))
      note(`${where(l)} has ${l.words} ${unit}. Listeners can not go back. Make two of it.`)
    if (/https?:|www\.|[@#&%=→]|\p{Extended_Pictographic}/u.test(l.text.replace(/\d ?%/g, '')))
      note(`${where(l)} holds signs that are hard to read aloud. Write them as words.`)
    if (l.to - l.from < 0.25)
      note(
        `${where(l)} is only ${f1(l.to - l.from)} s long. Voices say single short words badly. Join it to its neighbour.`,
      )
  }
  // Words whose sound can not be guessed: names in capitals and letters mixed with digits.
  const odd = new Map()
  for (const l of lines)
    l.text.split(/\s+/).length === l.said.length &&
      l.text.split(/\s+/).forEach((w, i) => {
        const clean = w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '')
        if (/^(?=.*\p{Lu}.*\p{Lu})[\p{L}\d.-]+$/u.test(clean) || /\p{L}\d|\d\p{L}/u.test(clean))
          odd.set(clean, l.said[i])
      })
  if (odd.size)
    note(
      `Is this read as it should be? ${list(
        [...odd].map(([w, s]) => `${w} as "${s}"`),
        6,
      )}. If not, add a line at the top, for example: read ${[...odd.keys()][0]}: how it sounds`,
    )
  // Pauses
  let since = 0
  lines.forEach((l, i) => {
    const next = lines[i + 1]
    if (!next) return
    const gap = next.from - l.to
    if (gap > 3.2 && !rests.some((r) => r.from < next.from && r.to > l.to))
      note(`${f1(gap)} s of silence at ${clock(l.to)}. Players look broken after three.`)
    if (gap > 0.6) since = next.from
    else if (next.to - since > 50) {
      note(
        `From ${clock(since)} on there is no real pause for ${Math.round(next.to - since)} s. Start a new paragraph, or write [pause 1].`,
      )
      since = next.from
    }
  })
  const talk = lines.reduce((n, l) => n + l.to - l.from, 0)
  if (script.chapters.length < 2 && talk > 240)
    note('More than four minutes in one piece. Give it chapters with # Title.')
  if (script.voices.length > 1)
    for (const v of script.voices) {
      const mine = lines.filter((l) => l.voice === v.name),
        part = mine.reduce((n, l) => n + l.to - l.from, 0) / talk
      let run = 0
      for (const l of lines) {
        run = l.voice === v.name ? run + l.to - l.from : 0
        if (run > 40) {
          note(
            `${v.name} speaks for more than 40 s without an answer (${clock(l.to)}). In a conversation the other one reacts.`,
          )
          break
        }
      }
      if (part > 0 && part < 0.15 && script.voices.length === 2 && talk > 30)
        note(`${v.name} has only ${Math.round(part * 100)} % of the talk.`)
    }
}
