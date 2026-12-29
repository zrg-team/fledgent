/* A small piece to start from. Change the plan first, then the motif, then the instruments.
 * All words and signs: references/music.md of the skill. */
export default (m) => {
  // The idea that returns. Numbers are steps of the scale, one sign is half a beat: - holds, . rests.
  const call = m.motif('5 - 3 5 6 - 5 . | 3 - 2 1 2 - - .', { near: 72, vel: 0.8 })
  const answer = m.motif("5 - 3 5 6 - 1' . | 7 - 6 - 5 - - .", { near: 72, vel: 0.84 })
  const close = m.motif('6 - 5 3 4 - 3 2 | 1 - - - - - . .', { near: 72, vel: 0.8 })

  return {
    title: 'First Light',
    kind: 'music',
    style: 'Calm pop',
    bpm: 96,
    key: 'D major',
    seed: 3,
    tone: 'warm',
    room: { decay: 1.8, size: 0.5 },
    look: { back: '#14202b', ink: '#f3ead9' },
    tracks: {
      keys: { play: 'felt' },
      melody: { play: 'flute', echo: { beats: 0.75, mix: 0.16 } },
      second: { play: 'glock', pan: 0.3 },
      bass: { play: 'bass' },
      drums: { kit: 'brush' },
      strings: { play: 'strings' },
    },
    form: [
      {
        name: 'Intro',
        bars: 4,
        chords: 'D | A/C# | Bm7 | Gmaj7',
        energy: 0.35,
        play: { keys: m.arp('1 3 5 3', { step: 0.5, near: 60 }) },
      },
      {
        name: 'A',
        bars: 8,
        chords: 'D | A/C# | Bm7 | Gmaj7 | D | A/C# | G A | D',
        energy: 0.5,
        play: {
          keys: m.chords('x---x-x-', { near: 60 }),
          melody: call.then(answer, call, close),
          bass: m.bass('1 - - . 5 - - .'),
        },
      },
      {
        name: 'B',
        bars: 8,
        chords: 'Bm7 | F#m7 | G | D/F# | Em7 | Bm7 | G | Asus4 A',
        energy: 0.75,
        play: {
          keys: m.arp('1 3 5 8 5 3', { step: 0.5, near: 62 }),
          melody: m
            .motif("1' - - 7 6 5 3 . | 5 - - - - - . . | 6 - 5 6 1' - 6 . | 5 - 3 - 2 - - .", {
              near: 72,
              vel: 0.85,
            })
            .then(
              m.motif("2 - 3 5 6 - 5 . | 1' - 7 6 7 - 5 . | 6 - 1' - 2' - 1' 6 | 2' - - - 7 - - -", {
                near: 72,
                vel: 0.9,
              }),
            ),
          bass: m.bass('1 - . 1 5 - 1 a'),
          drums: m.drums('brush', { fill: 'small' }),
          strings: m.chords('hold', { notes: 3, near: 66 }),
        },
      },
      {
        name: 'A again',
        bars: 8,
        chords: 'D | A/C# | Bm7 | Gmaj7 | D | A/C# | G A | D',
        energy: 0.65,
        play: {
          keys: m.chords('x-x-x-xx', { near: 60 }),
          melody: call.then(answer, call, close),
          second: call.then(answer, call, close).thin().up(2).wait(0.5).with({ vel: 0.5 }),
          bass: m.bass('1 - 5 - 8 - 5 a'),
          drums: m.drums('brush', { fill: 'big' }),
          strings: m.chords('hold', { notes: 3, near: 69 }),
        },
      },
      {
        name: 'End',
        bars: 3,
        chords: 'Gmaj7 | A7sus4 | D',
        energy: 0.35,
        slow: 0.7,
        play: {
          keys: m.arp('1 3 5 8 5 3 1 -', { step: 0.5, near: 60 }),
          melody: close.stretch(2).take(0, 12),
          bass: m.bass('1 - - - - - - -'),
        },
      },
    ],
  }
}
