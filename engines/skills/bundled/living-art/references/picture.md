# From a rule to a picture

## Have something to say before the code

"Generative art with noise" is no subject. Take a thing, a place or a process, and ask which rule it obeys: how sand is
raked, how an agate grows, how starlings keep apart, how rain runs down a window, how a loom crosses threads. The
rule becomes the code, the thing gives colours, format and title. Write one sentence before you begin: "Moon over water,
painted with a dry brush on red ground."

Offer three directions that differ in what one sees, not in colour, and take the best.

What everybody has seen, so only with a new idea: thin glowing lines on black, a sphere of points, noise through a rainbow,
random triangles, a mandala, white mountain rows on black, violet and turquoise glow, a galaxy.

## Composition

- **One leader.** The largest or lightest thing stands at a third, not in the middle. Or exactly in the middle, on purpose.
- **Three sizes:** one large, some middle, many small. Chance alone gives everything the same size. `fall` in `pack`, a list for
  `random.pick` or `random() ** 3` repair that.
- **Rest.** A third of the picture is quiet. Chance fills everything equally, and that is what makes it wallpaper.
- **A break in the rule:** one row that is missing, one red dot, one stone apart.
- **Edges.** Either everything runs over the edge (begin 60 units outside), or an even margin of 6 to 10 percent. Nothing in between.
- **From far and from near.** At arm's length one sees the form, with the nose at the glass the hairs, the grain, the hatching.
  A piece needs both.

## Chance

- Decide what chance may choose: the place of the leader, one of four palettes, the wind. Everything else follows from it.
- Chance around a good value (`gauss`) instead of between two extremes (`range`).
- `look` shows six seeds. If one is ugly, narrow the ranges until none is. If all look alike, let chance choose something larger.
- Choose palettes from a list you have looked at. Never random hues.
- At the end look at 24 seeds (`--seeds 24`), take the best as `seed`, and name two more to the user.

## Colour

- Three to five colours and the ground: one dark, one light, two that belong together, one that disagrees. Take them from the
  subject: a photograph in your mind of the enamel, the moss, the rust.
- Build them in OKLCH: `oklch(lightness, strength, hue)`. The same lightness looks equally light in every hue. Lightness carries
  the form, so test it: would the picture work in grey?
- Strength 0.02 to 0.06 for grounds, 0.08 to 0.14 for most, over 0.17 for one accent.
- Shadows change the hue, they do not only get darker: warm light, cool shadow. `mix('#0d1c33', '#f0cf94', 0.5)` stays clean, while the
  mixture of RGB values gets muddy.
- A coloured ground that shines through between the strokes joins all colours. Red under blue, ochre under green.
- Pure black and pure white only for a reason. Ink is `#1a1c1f`, paper is `#f1ede3` or cooler.

Palettes that work, ground first: `#5b2216 #0d1c33 #2f6d85 #93b3a4 #f5a35c` / `#efeee8 #20211f #4c6b2f` /
`#12171c #1f3f57 #a9c4c9 #e8eeec #6b5a48` / `#dfe3dc #17323a #3f7f7a #d9b36a #c1502e` / `#f3d9cd #5b1a2b #a63f4b #df8f7e` /
`#12343b #e8d8b4 #e0a458 #b7472a`.

## Surface

Computers draw too well. Give the picture a material: hairs of a brush, uneven ink, paper that takes colour differently,
lines that wobble a little, a second coat that does not cover the first. `grain(0.25)` to `grain(0.4)` at the end binds the colours
and hides steps in soft transitions. One material for each piece.

## Movement

Slow. Something that grows, breathes or drifts for 12 to 30 seconds. One thing moves, the rest stands. No flashing: at most a
small part of the picture may change its lightness within a second.

## The last look

Would you hang it over your own table? What is the first thing you see, and is it the thing in the title? Cover the best part with
your thumb: does the rest still hold? If the answer is no, change the rule or the subject, not the noise.
