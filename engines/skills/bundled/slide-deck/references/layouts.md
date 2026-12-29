# Layouts that work

All of them stand in a `section` with this base. Change colours, fonts and proportions to fit.

```css
section { padding: 110px 130px 100px; background: var(--paper); color: var(--ink); font: 40px/1.45 var(--text); }
h1 { font: 600 136px/1.02 var(--head); } h2 { max-width: 1500px; font: 600 72px/1.12 var(--head); text-wrap: balance; }
.foot { position: absolute; right: 130px; bottom: 54px; font-size: 24px; }   /* data-number data-minor */
.source { position: absolute; left: 130px; bottom: 54px; font-size: 24px; } /* data-minor */
```

**Title over a picture.** The picture fills the slide, the words stand at the lower left, where it is
calm. `section { display: grid; align-content: end; gap: 40px }`, the SVG or image with
`position: absolute; inset: 0; width: 100%; height: 100%`, the text with `position: relative`.

**One number.** `.number { font: 600 300px/0.9 var(--head); color: var(--accent) }` and one line that
says what it counts, for whom and since when. Next to it the chart that proves it:
`display: grid; grid-template: auto 1fr / 1fr 1.25fr; gap: 60px 100px`, with `grid-column: 1 / -1` for
the heading.

**Three cases.** `grid-template-columns: repeat(3, 1fr)`. A thick line on top of each one, a short name in
the font of the headings, two sentences. If it is only words, give each one a small drawing.

**A table with a winner.** At most five rows and five columns, numbers to the right with
`font-variant-numeric: tabular-nums`, thin lines between rows and none between columns. Colour the one
cell that the heading talks about.

**Before and after.** Two halves without a gap, the left one pale, the right one in full colour.

**A path.** Steps from left to right on one line, at most five. The step where we are now is filled,
the others are outlines.

**A quote.** Up to 25 words at 80 px, the name below it. Only quotes that somebody really said.

**The end.** Dark or in the accent colour: what should happen, who does it, by when.

## Charts as SVG

- Compare: horizontal bars, sorted, with the value at the end of the bar and no axis.
- Over time: one line, at most four. Write the name at the end of each line instead of a legend.
- Parts of a whole: one bar cut into pieces. A circle only for two or three parts.
- Everything in grey except the part that the heading is about.
