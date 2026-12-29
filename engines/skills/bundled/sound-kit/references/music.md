# Music from notes

`song.mjs` holds the score: tracks (who plays), and a form (what they play in each section). Bars and
beats, not seconds. The script gives every player a human touch, a room and a level.

## Plan first

Write these five lines as a comment at the top of the file before any note:

1. **What for:** "menu of a sad space game, may run for ten minutes".
2. **Plan of sections** with bars and one word each: Intro 4 thin, A 8 calm, B 8 open, Break 4 empty,
   A again 8 full, End 2.
3. **The motif:** 3 to 7 notes that somebody can hum. One rhythm, one leap, then steps back.
4. **What is new in each section:** a voice comes, a voice goes, another height, other chords.
5. **The highest moment:** where, and with what. Usually two thirds into the piece.

## How it does not become a boring four-bar loop

- **The motif returns, and never the same.** A: as it is. Answer: the same start, another end
  (`.end('1')`). B: its rhythm on other notes (`.up(2)`), or longer (`.stretch(2)`). Last A: with a second
  voice, an octave higher, or with an echo of its head (`.take(0, 4)`).
- **Something changes every 4 bars, something large every 8:** the drum fill, the bass line, a new
  track, a rest. The best change is to take away: a break without drums before the last part.
- **Contrast between A and B in at least three of these:** height of the melody, number of notes, the
  chord that it starts with (vi or IV instead of I), rhythm of the chords, instruments, energy.
- **Leave holes.** A melody needs air at the end of each phrase, at least one beat in two bars.
- **Each voice has its own floor:** bass E1 to E3, chords C3 to C5, melody C4 to C6. Two parts at one
  height hide each other.
- **A real end:** the last chord is the home chord, at least a bar long, with `slow: 0.7` in the last
  section, or a clear stop on beat 1. Never a fade.
- **A true loop** (`loop: true`): the last chord leads to the first one (V or bVII to I), the last bar has a
  small fill, the melody starts with an upbeat, no `slow`. 24 to 48 bars, or players get tired of it.

## The score

```js
export default (m) => {
  const call = m.motif("5 - 3 5 6 - 5 . | 3 - 2 3 1 - - .", { near: 72, vel: 0.8 })
  return {
    title: 'First Light', style: 'Calm pop', bpm: 96, key: 'D major',
    // meter: 3, swing: 0.58, loop: true, seed: 3, loudness: -14, tape: 0.3
    tone: 'warm', // neutral, warm, dark, bright, airy, acoustic
    room: { decay: 1.8, size: 0.5 },
    look: { back: '#14202b', ink: '#f3ead9' }, // tracks: ['#ffd166', ...] one colour for each
    tracks: { keys: { play: 'felt' }, melody: { play: 'flute', echo: { beats: 0.75, mix: 0.16 } }, bass: { play: 'bass' }, drums: { kit: 'brush' } },
    form: [
      { name: 'A', bars: 8, chords: 'D | A/C# | Bm7 | Gmaj7', energy: 0.5, play: {
        melody: call.then(call.end('5')),
        keys: m.chords('x---x-x-', { near: 60 }),
        bass: m.bass('1 - - . 5 - - .'),
        drums: m.drums('brush', { fill: 'small' }) } },
    ],
  }
}
```

A section may also have `key`, `bpm`, `slow`, `level`. Bars of `chords` repeat until the section is full. Two
chords in one bar: `G A`; `-` keeps the last chord for one more bar, `%` plays the bar again. `energy` (0 to 1, or a list that moves) changes strength and brightness.

**`m.motif(text, { near, vel, gate, step })`**: one sign is half a beat (`step: 0.25` for a quarter).
`1` to `7` are steps of the scale of the key, `1'` an octave up, `5,` an octave down, `-` holds, `.` is
silence, `#4` and `b7` a half step beside, `!` and `?` louder and softer, `~` slides, `1+3+5` together, `|`
checks the bar. Or names of notes: `"d5 - f#5 a5"`. `near: 72` puts step 1 near C5.
**In a minor key 3, 6 and 7 are already the low ones.** Write `3`, not `b3`; `#7` is the leading tone.
It can change: `.up(n) .down(n) .octave(n) .invert() .reverse() .stretch(2) .take(from, to) .end('1')
.then(a, b) .times(n) .thin() .wait(beats) .with({ vel, near, fit: true })`. `fit` moves long notes onto the chord.

**`m.chords(rhythm, { near, notes, strum, open, vel })`**: `'hold'`, or `x` hit, `X` loud, `o` soft, `-` on, `.` off. The
voices move by the shortest way. **`m.arp('1 3 5 3', { step, near })`**: tones of the chord, also `up`, `updown`.
**`m.bass('1 . 5 8 a')`**: `a` leads into the next chord. **`m.drums(name or { kick: 'x... x...' }, { fill, crash,
without: ['hat'] })`**. **`m.hit({ beat, len, key, drum })`**, **`m.rise(4, { drum: 'swell' })`**, **`m.only(5, 8, part)`** plays
only in these bars. A track may get a list of parts.

**Tracks:** `level` (dB beside its usual place), `pan`, `room`, `echo: { beats, mix }`, `chorus`, `drive`, `bits`,
`low`, `high` (cuts in Hz), `eq: [[3200, -3]]`, `duck`, `octave`, `late` (ms), `tight: true` (like a machine),
`role`, `synth: true` (no recording). `list instruments` shows all with their range.

## Styles that work

| Style | bpm | Chords | Tracks |
| --- | --- | --- | --- |
| Lo-fi | 70-88, swing 0.58 | maj9, m9, 13sus4 | epiano, felt melody, upright, kit lofi `late: 8`, vinyl; tape 0.35, warm |
| Chiptune | 130-160 | plain triads, bVI bVII I | chip lead `duty: 25`, chip arp `duty: 50`, steps, kit chip; `synth` by nature, room small |
| Orchestra | 60-100 | minor to major, sus4 | strings hold, cellos, horns, oboe melody, timpani, kit orchestra; acoustic, room 2.6 s |
| Synthwave | 84-118 | vi IV I V, long | supersaw pad, lead, synthbass eighths, kit neon, groove synthwave; bright |
| Ambient | 50-70 | add9, maj7, few | pad, glass, felt, bell, no drums; echo, room 4 s, airy |
| Quiet piano | 60-80 | add9, m7, slash | piano melody, felt left hand, celesta; acoustic |
| Jazz funk | 95-110, swing 0.56 | m9, 13, 7#9 | epiano, vibes, muted guitar, bass, kit studio, groove boombap |
| Bossa | 120-140 | maj7, m7, 7b9 | nylon, flute, upright, kit brush, groove bossa |
| House | 118-126 | m9, short stabs | piano or organ stabs, bass offbeat, kit electro, groove house |
| Jingle | 100-130 | I IV V I | 2 to 4 bars, one motif, hit on the last beat, ring out |

## Targets

| What | Value | Source |
| --- | --- | --- |
| Loudness | -14 LUFS for a piece, -16 for a loop under a game | the goal of this script |
| True peak | below -1 dB | EBU R 128, Apple |
| Melody | about 3 to 5 LU below the whole mix | De Man et al., ISMIR 2014: lead voice -3 LU |
| Bass, drums | about 7 to 13 LU below it | the same |
| Spectrum | falls about 5 dB each octave from 100 Hz to 4 kHz, then faster | Pestana et al., AES 135, 2013 |
| Range | 3 to 10 LU, so that one part can be quiet | an estimate |

The picture shows ten octaves as bars. Green band: within 5 dB of finished music. `neutral` follows the
source above, the other tones are estimates that start from it.

## Files

WAV (loops carry loop points for game engines), M4A (loops without a gap in Chrome), MIDI with names,
sections and speed, for any music program, and the page. `--stems` writes each track, for a game that
adds instruments when a fight begins.
