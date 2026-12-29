# Drawing a sign that lasts

Work in `viewBox="0 0 512 512"` and leave 40 to 60 on each side.

- **Few shapes.** Two to four that touch, overlap or leave a gap on purpose. Take one away and see
  whether you miss it.
- **One grid.** Use a small set of numbers for everything: radii 32, 64, 128 and gaps of 32. Things that
  are almost the same size look like mistakes, so make them equal or clearly different.
- **Thick enough.** At 16 pixels one pixel is 32 units. Lines and gaps below 40 disappear.
- **Shapes instead of lines.** `fill` stays correct when somebody changes the size in another program.
  Lines are fine for icons.
- **Holes.** Put both outlines in one path with `fill-rule="evenodd"`. A white shape on top is visible as
  soon as the background is not white.
- **Exact circles.** `<circle>`, or arcs in a path: `M96 256a160 160 0 1 0 320 0a160 160 0 1 0-320 0Z`.
- **Smooth joins.** The two handles of a curve point lie on one line. For a quarter circle with
  radius r the handle is 0.5523 r long.
- **The eye is not a ruler.** Round shapes must be 2 to 3% larger than square ones to look the same.
  Horizontal bars look thicker than vertical ones.
- **Cutting.** `clipPath` and `mask` work in browsers but cause trouble in print programs. Calculate the
  real outline when it is possible.

## Kinds of ideas

- A letter whose inside or gap forms a second thing.
- Two simple things of the subject that share one outline.
- A verb instead of a noun: growing, folding, joining, passing on.
- A pattern of equal parts in which one is different.
- Only the name, with one letter that carries the idea.

## Colour

- Choose the dark colour first. It carries the sign, and the second colour is the accent.
- Both must be at least 3 : 1 against white, or the sign needs its own background.
- A gradient is an extra. The sign has to work without it.
- Write down the final values as hex, together with the name of the font, in `brand/README.md`.
