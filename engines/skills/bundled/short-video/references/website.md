# A film about a website or a product

20 to 45 seconds that show the real interface, enlarged and moving. Wide first (1920x1080), the same
page upright with `--size 1080x1920`.

## Steps

1. `reel.mjs new NAME --kind film` makes the page.
2. `capture.mjs URL --to videos/NAME/shots` takes the pictures: first screen, whole page, sections,
   phone. URL may be an address, `localhost:5173` or a `file.html`. Open `shots/sheet.png` and
   `shots/map-first.png`: the map has the names of all parts. Positions, colours and fonts stand in
   `shots/shots.json`.
3. Take the states that the story needs. Each gets a name, and all stay together in `shots`:

```bash
capture.mjs URL --to videos/NAME/shots --name plan --at "#app"
capture.mjs URL --to videos/NAME/shots --name done --at "#app" --do 'click "Fill gaps"'
capture.mjs URL --to videos/NAME/shots --name typed --at "#app" --do 'type #note = Hello' --pick ".card"
```

`--at` puts an element at the top, so that states of the same place lie exactly over each other.
`--pick` cuts elements out with their round corners. `--dark`, `--size 1440x900`, `--hide ".chat"`.

**It really clicks.** Never click what sends, buys, publishes or deletes on a live site. Use the
project on this computer for that. Pages behind a login are not reachable: ask for the local project.
Look for names, addresses and prices of real people in the pictures and hide them. Cookie notices
are hidden in our copy only, and the script says so. `--fonts` only for the user's own or free fonts.

## The story

| Seconds  | What                                                          |
| -------- | ------------------------------------------------------------- |
| 0-3      | The problem as a question, large. No logo, no "introducing".  |
| 3-6      | The whole window, and what it is in one line                  |
| 6-20     | One task from start to end: the click causes the next picture |
| then     | Two or three single parts, 1.8 s each, and the phone          |
| last 2-3 | Name, what it does, where to find it                          |

- Show only what exists. Never draw a button, a number or a customer that the product does not have.
- No slideshow of whole pages. Enlarge the part that matters 1.6 to 2.3 times.
- A text stays 0.5 s plus 0.3 s for each word. Five words at a time, not where the interface moves.
- One movement at a time. The camera rests while something is clicked or read.
- Use colours and font of the site. Give a new background to a scene when the subject changes.

## The pieces

```html
<div class="light" data-light="window"></div>
<!-- behind everything: studio or window -->
<h2 data-words data-in="rise 0.3" data-from="1" data-to="3">Word by word</h2>
<img data-cut="card" data-zoom="2.2" data-in="drop 0.4" />
<!-- a part from --pick -->
<div
  class="screen"
  data-view="plan"
  data-address="example.com"
  data-camera="0 all 0.92 at 0.76 0.56 tilt 5 -17; 2.3 card+save 1.9; 5 40,600,520,300 2 at 0.4 0.6 in 0.8"
  data-swap="4.4 done pop card; 8 typed type note in 1.6"
  data-pointer="2.7 from right; 4.4 save click; 5.6 to right"
  data-lift="5.7 card 1.6; 7.1 none"
  data-focus="7.4 note; 9 none"
></div>
```

Steps are divided by `;` and start with their second in the scene.

| Attribute             | One step                                                                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `data-camera`         | time, target, zoom, `at` x y in the picture (0-1), `tilt` x y, `in` seconds. Target: `all`, a part, parts with `+`, or `x,y,w,h` |
| `data-swap`           | time, the next view, `pop` parts that changed, or `type` FIELD `in` seconds                                                      |
| `data-pointer`        | time, part, `click`, `at` x y inside of it; `from right`, `to right`                                                             |
| `data-lift`           | time, part, size: it rises out of the page. `none` puts it back                                                                  |
| `data-focus`          | time, part: the rest gets darker                                                                                                 |
| `data-in`, `data-out` | `rise drop left right deep grow fade none`, wait, length                                                                         |

- `data-frame="phone"`, `browser` or `none`. A view taken with `--phone` gets a phone by itself.
- Every attribute can have a version for one shape: `data-camera-tall`. In CSS use
  `[data-shape='tall'] h2 { ... }`.
- Sound for what is seen: `click` at the click, `pop` when something appears, `key` while typing,
  `whoosh` for a move of the camera.
- Judge a movement with `look --strip 4-6`. Then check both shapes, each with its `--size`.
