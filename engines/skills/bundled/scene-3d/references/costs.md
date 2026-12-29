# Costs, phones, and other websites

## Budget

`check` measures every view. More than this makes phones hot and slow.

| | Computer | Phone |
| --- | --- | --- |
| Draw calls for one picture, with shadows | 220 | 160 |
| Triangles | 1.2 million | 700 thousand |
| Lights / with shadows | 8 / 2 | 8 / 2 |
| Textures | 260 MB | 260 MB |
| Code for one picture | 5 ms | 5 ms |
| `index.html` | 12 MB | 12 MB |

- Every material in every separate object is one draw call, and one more for its shadow. `join(group)`
  makes one for each material, `copies()` one for all copies.
- Round things cost triangles: `{ round: 24 }` is enough for small ones. A thing smaller than a thumb
  needs no `soft` edge.
- One light with a shadow is enough. Lamps are `paint.glow` and need no light of their own, except for
  one or two that should shine on something.
- `paint.glass({ thick: true })` draws the scene twice. Use it for one hero object only.

The stage helps: at most two pixels for one, 1.75 on phones. When pictures take longer than 27 ms for a
while, it lowers sharpness, then the soft shadows in corners, then bloom. It rests while the page is
hidden or scrolled away. Without WebGL the page shows the text in `.sorry`.

## Into a website

`index.html` is complete. The simplest way is a frame that keeps its shape:

```html
<iframe src="/speaker/index.html" title="The speaker in 3D" loading="lazy"
  style="width: 100%; aspect-ratio: 16 / 9; border: 0"></iframe>
```

- In a page that scrolls use `stage({ zoom: false })`: the wheel and a finger then scroll the page.
- For a background behind other content leave out the words in `page.html` and use `orbit: false`.
- To build it into a page with its own bundler, copy `main.js` and `kit/`, install three 0.188, and give
  the stage its element: `stage({ parent: '#viewer' })`. That element needs a height.
- The page uses inline modules. A strict `Content-Security-Policy` has to allow
  `script-src 'unsafe-inline' data:` for this file.

## GLB and USDZ

`glb` saves what is in `s.subject`, with textures. It opens in Blender, in game engines and in
`<model-viewer>`. `usdz` is for AR Quick Look on iPhone and iPad: `<a rel="ar" href="speaker.usdz"><img
src="speaker.jpg" alt=""></a>`. Effects such as moving water, bloom and glass that bends light stay in the page. For AR use real
sizes: when the subject was built ten times larger, set `s.subject.scale.setScalar(0.1)` before you save.

## When something is wrong

| What one sees | Why |
| --- | --- |
| Nothing, no error | The camera is inside the subject, or it is not in `s.subject` or `s.scene` |
| Stripes on surfaces | Two faces in the same place: move one by a millimetre |
| Shadow only in one part | `area` in `run`, or `s.light.cover(middle, radius)` |
| Inside of a body is missing | `material.side = THREE.DoubleSide` on a clone |
| Everything flat and grey | `envPower` and `fill` too high, sun too weak |
| Metal is black | Nothing to reflect: another rig, or `envPower` |
| Things jump in `look` | Time not from `run`, or `Math.random()` without `random(seed)` |
