---
name: living-art
description: Makes generative art as one HTML file that works by double click, with seeds, sliders and a wall around it. Paints on canvas, writes WebGL shaders and draws lines for a pen plotter, without any library, and exports PNG for large prints, SVG in layers for each pen and seamless loops as MP4. Use when the user wants generative or algorithmic art, a shader, a plotter drawing, an abstract picture for a wall, an animated background, or a pattern that is never the same twice.
license: MIT
---

# Pictures made by rules and chance

A piece is a rule plus chance. The same seed always gives the same picture, another seed gives a brother of it. You write
the rule, and everything around it is there: seeded chance, noise, colour, shapes, the page, the files.

The script needs Node.js 22 and Chrome or Edge. It downloads nothing and sends nothing.

## Workflow

1. **Find the subject.** Read [references/picture.md](references/picture.md). One sentence: what one sees, which rule it follows,
   which material it seems to be made of. Offer three different directions in one sentence each, and go on with the best one
   unless the user wants to choose. Ask only what decides: for a wall, a screen or a plotter? Which size?
2. **Choose the kind.**
   - `canvas`: things that are placed one after the other. Strokes, circles, layers, paint.
   - `shader`: every point calculated at once. Surfaces, light, liquids, stone, and everything that moves smoothly.
   - `lines`: for a pen plotter or a fine drawing. Millimetres, pens, no areas.
3. **Start.** `node <this folder>/scripts/art.mjs new NAME --kind canvas` makes `art/NAME/index.html`. `--size 1000x1250` sets the
   shape, for lines in millimetres such as `297x420`. The picture in it is a grey sample. Nothing of it may be left.
4. **Write the piece** at the top of this file. All tools: [references/tools.md](references/tools.md). Tested code for flow fields, circle
   packing, reaction and diffusion, bent space, distance fields, rays, halftones and pen lines:
   [references/technique.md](references/technique.md). First the large forms in two tones, then colour, then surface.
5. **Look early.** `... art.mjs look art/NAME` puts six seeds on `look/sheet.png`. Open it as an image, in a Fledgent session with
   `freehand look art/NAME/look/sheet.png`. Then:
   - `--seed 7` one large picture, for the details
   - `--vary wind` one slider from end to end
   - `--moments` eight moments of a loop
   - `--page` the page on a desk and on a phone
6. **Judge like somebody who pays for the frame.** What is wrong, in words? Fix the largest thing first. Four or five rounds are
   normal. If it is still only pretty after three, change the subject or the rule.
7. **Check.** `... art.mjs check art/NAME` finds errors in shaders with their line, empty pictures, chance that is not seeded,
   sizes that count in screen points, sliders without effect, a loop that jumps, pages that do not fit, slow drawing and lines
   that tear the paper. Fix or explain every `CHECK:` line.
8. **Choose the seed** out of `--seeds 24`, write it into the piece, and export.
   `... art.mjs export art/NAME` writes `out/`: a PNG with 5000 points on the long side (42 cm at 300 dpi), for lines also an SVG with one layer
   for each pen. `--width 7000` for more, `--set wind=1.5` for other sliders.
   `--film` writes one round of the loop as MP4.
9. **Hand over** `index.html` first: one file, it works without the internet, on phones too. Say what the sliders do, that N gives a new
   seed, and name two or three seeds that you like.

## Rules that save time

- Chance only from `random` and `noise`. Never `Math.random`, `Date` or a counter that lives outside of `draw`.
- All sizes in the units of the piece. Then the small picture and the large print are the same.
- Mix directions, not angles, and colours with `mix` or `blend`.
- A canvas piece may take two seconds, because people see it grow. A moving one has 0.03 seconds for each picture, so
  moving pieces are nearly always shaders.
- `random.fork('name')` for each part, so that one slider does not throw everything over.

## Honest limits

- The script works without a graphics card. A film of 24 seconds from a shader takes some minutes there. The `Film` button on the
  page uses the graphics card and needs less than one. Say so before you start a long film.
- Made for Chrome and Edge. The page uses only what Firefox and Safari have today, but it was not tested there, and they
  may ignore `ctx.filter`. MP4 needs Chrome or Edge.
- A plotter takes the SVG in millimetres, one layer for each pen. Which pen lies where, people set in the program of their plotter.
- PNG is RGB. A printer makes strong blue, green and orange calmer.
- Do not copy the work or the recognisable style of a living artist. Name a school, a material or a craft instead.
