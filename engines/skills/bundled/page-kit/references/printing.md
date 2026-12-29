# The look of ink on paper

Flat vector shapes look like a stock library. A printing technique gives them a body, and it is what makes a
named style believable. Take one or two, not all of them. Every snippet was rendered, and its PDF was looked at.

## What happens in the PDF

| Stays sharp at any size | Turns into pixels (300 dpi) |
| --- | --- |
| shapes, letters, lines, gradients, `mix-blend-mode`, `opacity`, `clip-path`, `text-shadow` without blur | `filter`, `mask`, blurred shadows, canvas |

A filter over a whole A3 page makes a file of 30 MB and more, and takes half a minute. Put it on the shapes that
need it. PDFs are RGB: a printer turns the colours into ink. Never promise a colour.

## Sprayed grain: lithograph, airbrush, risograph

The gradient of a shape decides how dense the drops are. First the flat shape, then the same shape with the
gradient and the filter.

```html
<section style="background: #f1b929">
  <svg data-bleed>
    <defs>
      <filter id="spray" x="-2%" y="-2%" width="104%" height="104%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="2.4" numOctaves="2" seed="4" result="n" />
        <feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.5 0.6 0 0 -0.55" result="grain" />
        <feComposite in="SourceAlpha" in2="grain" operator="arithmetic" k2="5" k3="5" k4="-4.6" result="dots" />
        <feComposite in="SourceGraphic" in2="dots" operator="in" />
      </filter>
      <linearGradient id="shade" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0.3" stop-color="#5a1a12" stop-opacity="0" />
        <stop offset="1" stop-color="#5a1a12" stop-opacity="0.95" />
      </linearGradient>
    </defs>
    <circle cx="105" cy="140" r="78" fill="#d9432b" />
    <circle cx="105" cy="140" r="78" fill="url(#shade)" filter="url(#spray)" />
  </svg>
</section>
```

`baseFrequency` counts in the unit of the drawing: 0.8 when that is a pixel,
about 2.4 when it is a millimetre.

## Halftone dots: newspaper, comic, silk screen

Draw the dots yourself, turned by 15 to 45 degrees. Their size follows any function: a gradient, a ball with
light on it, a wave. This stays sharp.

```html
<section style="background: #f4f0e6">
  <svg data-bleed id="dots" fill="#1b2a6b"></svg>
  <script>
    {
      let d = ''
      const step = 3.2, turn = Math.PI / 7
      for (let a = -90; a < 90; a++)
        for (let b = -90; b < 90; b++) {
          const x = 105 + (a * Math.cos(turn) - b * Math.sin(turn)) * step
          const y = 148 + (a * Math.sin(turn) + b * Math.cos(turn)) * step
          if (x < -5 || x > 215 || y < -5 || y > 302) continue
          // A ball with light from the upper left. The value is 0 for paper and 1 for full ink.
          const u = (x - 105) / 82, v = (y - 148) / 82, inside = u * u + v * v < 1
          const light = inside ? Math.max(0, -u * 0.55 - v * 0.6 + Math.sqrt(1 - u * u - v * v) * 0.55) : 0
          const ink = inside ? 1 - light : 0.1 + 0.25 * (y / 297)
          d += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(step * 0.72 * Math.sqrt(ink)).toFixed(2)}"/>`
        }
      document.getElementById('dots').innerHTML = d
    }
  </script>
</section>
```

## Two inks on top of each other: risograph, silk screen

Two or three strong inks. Where they meet, a third colour appears. Move one of them by 0.3 to 0.8 mm: no old press
was exact.

```html
<section style="background: #ffffff">
  <svg data-bleed style="isolation: isolate">
    <g style="mix-blend-mode: multiply" fill="#ff5a4f"><circle cx="82" cy="120" r="62" /><rect x="40" y="190" width="130" height="60" /></g>
    <g style="mix-blend-mode: multiply" fill="#1f8fc4" transform="translate(0.6 0.4)"><circle cx="128" cy="150" r="62" /><rect x="40" y="220" width="130" height="60" /></g>
  </svg>
</section>
```

## Cut in wood or linoleum

- **Lines that swell.** Draw the outline twice, the second time moved by a third of its width. One direction gets
  thicker, like the edge of a knife.
- **Cuts instead of grey.** Rows of short pointed wedges follow the form: `M x y Q` to the point and back.
- **Order of printing.** For each part the colour first, 1 mm off, then the black. Parts at the back come first.
- **Missing ink.** Small spots in the colour of the paper over the black, many tiny ones and few larger ones.

```html
<section style="background: #c9341d">
  <svg data-bleed id="wood"></svg>
  <script>
    {
      let seed = 5
      const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
      const wedge = (x, y, angle, long, wide, fill) => {
        const c = Math.cos(angle), s = Math.sin(angle)
        return `<path d="M${x - s * wide} ${y + c * wide}Q${x + c * long * 0.5 - s * wide} ${y + s * long * 0.5 + c * wide} ${x + c * long} ${y + s * long}Q${x + c * long * 0.5} ${y + s * long * 0.5} ${x + s * wide} ${y - c * wide}Z" fill="${fill}"/>`
      }
      const shape = 'M105 60C150 60 178 100 176 150C174 206 146 236 105 238C64 236 36 206 34 150C32 100 60 60 105 60Z'
      let out = `<path d="${shape}" fill="#f7ead0" transform="translate(1.1 0.8)"/><g fill="none" stroke="#1c1512" stroke-width="2.6"><path d="${shape}"/><path d="${shape}" transform="translate(0.9 0.6)"/></g>`
      for (let i = 0; i < 44; i++) {
        const a = -0.6 + (i / 43) * 2.6
        out += wedge(105 + Math.cos(a) * 71, 149 + Math.sin(a) * 88, a + Math.PI + 0.35, 22 + random() * 16, 1.5, '#1c1512')
      }
      for (let i = 0; i < 500; i++) out += `<circle cx="${random() * 210}" cy="${random() * 297}" r="${0.08 + random() ** 6 * 0.7}" fill="#c9341d"/>`
      document.getElementById('wood').innerHTML = out
    }
  </script>
</section>
```

## Letters with a second block

`text-shadow` without blur, in steps of 0.3 mm, makes a solid block behind the letters:
`text-shadow: 0.3mm 0.3mm 0 #111, 0.6mm 0.6mm 0 #111, 0.9mm 0.9mm 0 #111`. It also helps where the colours of
letter and ground are equally light.

## Paper

A flat colour is fine. When the style asks for a paper, draw what makes it: brushed shell powder as 500 fine
lines, a fold as a very soft gradient. Do not fall back on cream for everything.

## For the printer

`export` writes `NAME-print.pdf` with 3 mm of bleed (`--bleed` for another size), the trim box, the bleed box and
crop marks in all four inks. Anything that touches the edge needs `data-bleed` or has to reach 3 mm over it: `check`
finds what stops at the cut. A flyer has two sections, front and back. Ask the printer for its own limits when
money is at stake.
