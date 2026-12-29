# Sound effects

`effects.mjs` holds a set. Each effect is a function that gets `s` and adds layers. Times are seconds,
heights are Hz, `gain` is about 0 to 1.

```js
export default {
  title: 'Moss Runner',
  about: 'Twelve sounds for a small platform game',
  look: { back: '#e9efe1', ink: '#1d2b22', accent: '#d9572b' }, // colours of the page
  takes: 3, // how many versions of each, 1 for a loop
  sounds: {
    coin: {
      group: 'Items', // heading on the page
      about: 'Two notes, a fourth apart',
      length: 0.9, // at most; silence at the end is cut
      level: 'normal', // loud, normal, soft, quiet, bed
      make(s) {
        s.hit({ of: 'coin', hz: 1175, long: 0.2, gain: 0.5 })
        s.hit({ of: 'coin', at: 0.075, hz: 1568, long: 0.6, gain: 0.6 })
        s.room({ mix: 0.1, decay: 0.5 })
      },
    },
  },
}
```

More settings for one effect: `loop: true` (ends join without a gap), `stereo: true` (for wide things;
effects that a game places itself stay mono), `takes: 5`.

## Layers

All take `at` (start), `gain`, `pan` (-1 to 1, may move), `filter: { kind: 'low'|'band'|'high', hz, q }`,
`drive`, `above` and `below` (cut in Hz), `tremolo: { hz, depth }`.

| Layer | For | Its own settings |
| --- | --- | --- |
| `s.tone` | beeps, lasers, notes | `hz`, `wave` (sine, triangle, saw, square, pulse25, organ), `len`, `env`, `fm: { ratio, index }`, `vibrato`, `unison: { count, cents }` |
| `s.noise` | air, dust, water, breath | `color` (white, pink, brown), `len`, `env`, `swell` in loops |
| `s.hit` | something is struck | `of` (wood, metal, glass, stone, plastic, ceramic, bell, skin, coin), `hz`, `hard` 0 to 1, `long` |
| `s.pluck` | strings, wires, springs | `hz`, `long`, `soft` |
| `s.thump` | weight: landings, punches | `from`, `to` in Hz, `drop`, `long` |
| `s.grains` | many small things: debris, rain, fire | `rate` per second, `len`, `grain: (u) => ({ kind: 'hit', ... })` |
| `s.whoosh` | things that pass by | `hz: [300, 1800, 500]`, `len`, `top`, `q` |
| `s.motor` | engines, machines | `rpm`, `cylinders`, `load`, `rattle`, `pipe` |
| `s.creak` | hinges, boards, brakes | `hz` (pace of the slips), `body`, `rough` |
| `s.throat` | monsters, small animals | `hz`, `vowel: 'ao'`, `size` (below 1 is small), `rough`, `breath` |

After the layers, for all of them together: `s.room({ mix, decay, size, tone })`, `s.echo({ time,
feedback, mix })`, `s.drive(0.3)`, `s.crush({ bits, rate })`, `s.chorus(0.5)`, `s.filter('peak', 900, 1, -4)`.

A value that moves is a list: `[800, 200]` from start to end, or `[[0, 250], [0.3, 900], [1, 200]]` with
the place from 0 to 1. `env: [0.002, 0.2]` is attack and fall, `[0.01, 0.1, 0.4]` attack, hold, fall.

For the difference between takes: `s.vary(400)` (6 % around it), `s.vary(400, 0.15)`, `s.between(a, b)`,
`s.pick([...])`. For loops: `s.drift(low, high, times)` wanders and comes back to its start.

## How a good effect is made

1. **Hit, body, tail.** The first 10 ms say what touches what (a click of noise or a hard `hit`). The
   body, 50 to 300 ms, says how big it is. The tail says where it happens (`room`).
2. **Size is pitch.** Twice as big is about an octave lower and rings longer. Start with `hz`.
3. **Movement tells the story.** Up is a jump, a gain, an opening. Down is a fall, a loss, a shot that
   leaves. A steady pitch is a machine or an interface.
4. **One layer for small speakers.** Phones play almost nothing below 200 Hz. A stomp needs a layer
   between 300 and 2000 Hz above its thump.
5. **Real things are never even.** Take several `hit` with odd distances, not one. Use `s.vary` for the
   pitch and the times.
6. **What is heard often is short and soft.** Steps, clicks and coins: under 0.4 s, no sharp peak
   between 2 and 5 kHz. What is rare may be long: level done, chest, explosion.
7. **One set, one world.** The same room for all things of one place, all tones from one chord or
   five-tone scale of the level music. Good and bad news differ in direction, not only in pitch.
8. **Interface sounds** answer within 10 ms, last 50 to 200 ms and are 6 dB softer than you think.
   An error is low and short, never shrill.

## Levels

The script brings each effect to a level by the loudest 50 ms, weighed like the ear: loud -8, normal
-12, soft -18, quiet -24, bed -26 dB. So a set is balanced before a game changes anything. True peaks
stay below -1 dB.

## Files

`wav/` for engines (48 kHz, 16 bit; loops carry loop points), `m4a/` for web and phones, `sounds.json`
with all names, takes and lengths for the code. In the game: play a random take, change the speed by
up to 5 %, never the same take twice in a row. For loops on a web page decode the file with
`decodeAudioData` and set `loop = true`; an `<audio loop>` leaves a gap in some browsers.
