# Layouts that work

Each one is a way to think, not a look. Take the bones, then dress them in the style you named. Two pages
in a row never use the same one. All snippets were rendered and looked at. They expect these variables:
`--paper`, `--ink`, `--accent`, `--head`, and `* { box-sizing: border-box; margin: 0 }`.

## Rules behind all of them

- **Scale contrast.** The largest thing is at least five times the smallest. Two sizes that are close look
  like a mistake. Three sizes are enough for a whole series.
- **One centre of gravity.** One thing takes more than half of the page. The rest gives it room.
- **Cut it.** An object that runs over the edge looks larger than the page. One that fits looks small.
- **One left edge.** Text, numbers and pictures share it. Leave it once, on purpose.
- **Empty space is on one side**, not spread evenly around everything.
- **Squint.** Two or three shapes of light and dark have to remain. `look --real` shows that in grey.

## 1. Type is the picture

Every line fills the width, so the words make a block. `data-fit` finds the size. For covers of two to four
short words, and for posters.

```html
<section style="padding: 120px 120px 170px; background: var(--accent); color: var(--paper); display: grid; align-content: end">
  <h1 style="font: 800 100px/0.86 var(--head); letter-spacing: -0.03em">
    <span data-fit>Sleep</span><span data-fit>is not</span><span data-fit>lazy.</span>
  </h1>
</section>
```

## 2. One big object

The thing itself, larger than the page, with the words in its calm part or in the corner it leaves free.

```html
<section style="background: var(--paper); color: var(--ink)">
  <svg viewBox="0 0 1080 1350" style="position: absolute; inset: 0">
    <circle cx="800" cy="1060" r="640" fill="var(--accent)" />
    <path d="M800 424C850 300 960 270 1060 290C990 380 900 424 800 424Z" fill="var(--ink)" />
  </svg>
  <h2 style="position: absolute; left: 96px; top: 96px; font: 800 132px/0.92 var(--head)">Peel it from<br />the bottom.</h2>
</section>
```

## 3. The diagram grows out of the thing

The object is the axis, the bars or the map. Labels stand on it, never in a legend. The heading says what the
diagram proves.

```html
<section style="background: var(--paper); color: var(--ink)">
  <h2 style="position: absolute; left: 96px; top: 96px; font: 800 118px/0.92 var(--head)">Half of it is<br />gone by six.</h2>
  <svg viewBox="0 0 1080 1350" style="position: absolute; inset: 0" font-family="var(--head)" font-weight="700" font-size="46">
    <rect y="1050" width="1080" height="300" fill="var(--ink)" />
    <g fill="var(--accent)"><rect x="96" y="500" width="250" height="550" /><rect x="376" y="760" width="250" height="290" opacity="0.6" /><rect x="656" y="905" width="250" height="145" opacity="0.35" /></g>
    <g fill="var(--paper)"><text x="96" y="1130">Noon</text><text x="376" y="1130">6 pm</text><text x="656" y="1130">Midnight</text></g>
  </svg>
</section>
```

## 4. Before and after

The same drawing twice, at the same size and place, with one difference. The seam is hard. The good side is
larger.

```html
<section style="display: grid; grid-template-columns: 2fr 3fr; font: 800 84px/1 var(--head)">
  <div style="padding: 96px 0 0 60px; background: var(--ink); color: var(--paper)">Wet<svg viewBox="0 0 400 700" style="position: absolute; left: 40px; bottom: 60px; width: 350px"><path d="M200 0C330 230 390 330 390 460A190 190 0 0 1 10 460C10 330 70 230 200 0Z" fill="var(--accent)" /></svg></div>
  <div style="padding: 96px 0 0 60px; background: var(--accent); color: var(--ink)">Dry in ten minutes<svg viewBox="0 0 400 700" style="position: absolute; left: 540px; bottom: 60px; width: 420px"><path d="M200 0C330 230 390 330 390 460A190 190 0 0 1 10 460C10 330 70 230 200 0Z" fill="none" stroke="var(--ink)" stroke-width="14" stroke-dasharray="4 40" stroke-linecap="round" /></svg></div>
</section>
```

## 5. A quote

The sentence is the size of a shout, its important word heavier or in colour. The quotation mark hangs outside of
the left edge. The name is small. Only what somebody really said.

```html
<section style="padding: 150px 70px 150px 150px; background: var(--ink); color: var(--paper); display: grid; align-content: space-between">
  <h2 style="font: 400 176px/1.02 var(--head); letter-spacing: -0.02em; text-indent: -0.4em">“I count the <b style="color: var(--accent)">empty</b> boxes first.”</h2>
  <p style="font: 600 40px/1.3 var(--head)">Night shift, gate 4</p>
</section>
```

## 6. A list that is not a list

At most four items. The number, the first letter or the drawing of each item carries the page, and each is
different. Lines between them, no boxes, no small icons.

```html
<section style="padding: 96px; background: var(--paper); color: var(--ink); display: grid; grid-template-rows: auto repeat(3, 1fr)">
  <h2 style="padding-bottom: 50px; font: 800 96px/1 var(--head)">Pack in this order</h2>
  <p style="display: flex; gap: 60px; align-items: center; border-top: 6px solid; font: 700 72px/1 var(--head)"><b style="width: 230px; font-size: 330px; line-height: 0.7; color: var(--accent)">1</b>Shoes, heavy</p>
  <p style="display: flex; gap: 60px; align-items: center; border-top: 6px solid; font: 700 72px/1 var(--head)"><b style="width: 230px; font-size: 330px; line-height: 0.7; color: var(--accent)">2</b>Rolled shirts</p>
  <p style="display: flex; gap: 60px; align-items: center; border-top: 6px solid; font: 700 72px/1 var(--head)"><b style="width: 230px; font-size: 330px; line-height: 0.7; color: var(--accent)">3</b>Charger on top</p>
</section>
```

## 7. A number

It is so large that it leaves the page. What it counts stands right below it, in one line. Something shows its size:
an area, a pile, a length.

```html
<section style="background: var(--accent); color: var(--ink)">
  <p data-minor style="position: absolute; left: -40px; top: 60px; font: 800 900px/0.8 var(--head); letter-spacing: -0.06em">73</p>
  <h2 style="position: absolute; left: 96px; bottom: 110px; width: 800px; font: 800 92px/1 var(--head)">litres for one short shower</h2>
</section>
```

## 8. The end

One thing to do, as a sentence with a verb. The first picture comes back, changed. No "thank you", no
list of links.

## A thread from page to page

Put a drawing with `data-thread` directly into `main`: `<svg data-thread>`. It lies behind all pages, counts in the
unit of the page, and `x` goes on: page 3 of a carousel begins at 2160. With `data-thread="front"` it lies on top.

- **A long thing:** a loaf, a road, a rope, a table, a receipt. It is cut, filled or used up on the way.
- **Something crosses the edge.** Half of it on this page makes people swipe for the other half.
- **One value changes:** the light from morning to night, the temperature as background colour, a level that rises.
- **A camera:** from far to near, or along a wall.

Text and faces must not lie on the cut between two pages.

## For paper

- **Diagonal.** Turn the whole block of words and shapes by one angle, 12 to 30 degrees, and let it run over
  the edges. Everything obeys the same angle.
- **Grid.** Two to six columns. The parts of the picture stand on the same lines as the text below them.
- **From below.** The horizon at a tenth of the height. The thing stands high above it.
- **Many and one.** A regular pattern in which one part is different. That one is the message.
- **Figure and hole.** The empty space between two shapes is the second picture.
- **Reading order of a poster:** picture or title from ten metres, date and place from three, the rest from one. So
  three sizes, and the third may be small.
- **A menu** is a list of names. Set the price right behind the dish, not in a column on the right, or people read
  prices only. At most seven dishes in a group.
- **An invitation** answers who, what, when, where, until when to answer. The when gets the size.

```html
<section style="background: var(--ink); color: var(--paper)">
  <div style="position: absolute; left: -200px; top: 300px; width: 1500px; padding: 60px 0 60px 330px; rotate: -18deg; background: var(--accent)">
    <h1 style="font: 800 210px/0.88 var(--head); letter-spacing: -0.03em">Night<br />market</h1>
    <p style="margin-top: 36px; font: 700 58px/1.2 var(--head)">Friday, 6 pm to midnight</p>
  </div>
</section>
```
