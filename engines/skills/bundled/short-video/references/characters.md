# A story with characters

20 to 60 seconds with one idea and one surprise. `reel.mjs new NAME --kind story` makes a page with
three shots that already work. The figures are drawn by `cast.js`: they walk, look at each other,
blink, breathe and move their mouth with the voice. You write what they do, not how.

## Write it first

- Somebody wants something, something is in the way, and the end is not what we thought. Two people
  and six to nine lines are enough for 40 seconds. A line has at most ten words.
- The first picture shows a question. Show the feeling before the reason.
- Your own figures and names only. No figure, costume or look that belongs to a film, game or brand.

## Voices

Give each line its speaker and voice. The same person keeps the same voice and pitch.

```html
<section id="ask" data-length="4">
  <p
    data-say="Who is there?"
    data-from="0.5"
    data-who="mai"
    data-voice="en_US-kristin-medium"
    data-pitch="1.14"
  ></p>
</section>
```

`speak` prints a number for each line: `@3` is its start, `@3.end` its end, `@3:word` a word in it,
and `@3.end+0.4` a little later. These work wherever a time stands. Voices that may be used in videos
that earn money are listed in [sound.md](sound.md).

## People

```js
cast.people({ mai: { kind: 'child', height: 400, hair: 'bob', top: 'coat', topColor: '#f0b429' } })
```

| What     | Values                                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`   | person child old cat fox dog bear rabbit mouse bird beast                                                                                                                                                       |
| `height` | in units: person 560, child 400, beast 590. The picture is 1920 units wide                                                                                                                                      |
| `hair`   | short fringe bob long bun ponytail curly spiky bald, with `hairColor`                                                                                                                                           |
| `top`    | sweater shirt coat dress, with `topColor`, `pattern: 'stripes'` or `'dots'`, `patternColor`                                                                                                                     |
| more     | `skin belly bottomColor shoes scarf glasses` (colours), `boots: true`, `beard: 'short'` or `'long'`, `hat: 'hood' 'beanie' 'cap' 'straw'` with `hatColor`, `horns: 'stub' 'leaf'`, `mask: true` for a pale face |

Every person needs another height, shape and main colour, so that a shadow is enough to know them.

## Shots

One `cast.shot` for each section. Steps are divided by `;`, and each starts with its second in the
section. What has no time is true from the start.

```js
cast.shot('ask', {
  set: 'forest',
  light: 'night',
  weather: 'fireflies',
  props: 'bench 900; lamp 1400 40 size 0.8',
  camera: '0 two mai bo; 3.2 close mai cut',
  mai: 'at 700 facing right; hold lantern scared; 1 walk 900; 2.4 look bo; @2.end startle surprised',
  bo: 'at 1330 facing left; hide; @3 point happy; 4 jump',
})
```

| What      | Values                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `set`     | meadow forest street room beach plain                                                                                          |
| `light`   | morning day evening night rain snow                                                                                            |
| `weather` | rain snow leaves fireflies dust none                                                                                           |
| `camera`  | `wide`, `full NAME`, `medium NAME`, `close NAME`, `two NAME NAME`, `frame X Y WIDTH`, then `cut` or `in 1.5`                   |
| go        | `at X Y`, `walk X`, `run X`, `sneak X`, `trudge X`, also `walk X in 3`                                                         |
| look      | `look NAME`, `left right up down front away free`; `turn left right front NAME`                                                |
| do        | `jump X`, `hop`, `nod`, `shake`, `startle`, `hold THING`, `drop`, `sit 96` (height of the seat)                                |
| pose      | stand relax wave point show shrug think hips cross cheer clap hug give hide cover recoil slump crouch reach lookout sit listen |
| feeling   | calm happy laughing sad crying angry surprised scared thinking tired shy proud sly loving                                      |
| things    | lantern balloon book cup flower umbrella letter ball star (also in the hand); bench chair table box lamp fire tree door        |

Own things: `cast.prop('kite', (b, t) => b.shape([[0, -40], [30, 0], [0, 40], [-30, 0]], '#e2553f'))`.
Own places: `cast.set('yard', ({ layer }) => layer(1, (b) => b.land(-6, 8, '#9dbf5e')))`.

## Staging

- **Two people stand 500 to 650 units apart.** Closer, their arms cover faces. `check` finds arms and
  people over a face, faces cut by the edge, and words over somebody.
- Start wide, so that we know the place. Then one size for one feeling: medium for speaking, close
  for a decision. Each cut changes the size or the person. Cut while somebody moves.
- One thing at a time: first the look, 0.2 s later the head, then the gesture, then the words.
- Hold a reaction for 0.6 to 1 s without words. The best laugh is in the silence.
- Give the listener something to do: a look, a nod, another feeling when the point comes.
- A person who leaves the picture comes back from the same side.
- The title stands where nobody is: in the sky, or when everybody has left.

Look at the sheet, and at every important move with `look --strip 4-6.5`.
