---
name: sprite-stack
description: Makes sprite stacks, the pixel art technique that shows a 3D object as a pile of flat slices. Use when the user wants a sprite stack, stacked sprites, a voxel-style car, building, prop or character for a 2D game, slices from a MagicaVoxel .vox file, or code that draws and turns a stack.
license: MIT
---

# Sprite stacks

A sprite stack is a small voxel model cut into horizontal slices. A game draws the slices on top of
each other, each one a pixel higher than the last, and turns every slice by the same angle. The
result looks like a 3D object that can face any direction, made of nothing but 2D images.

You describe a model in code, a script renders it, and you look at the result and improve it. The
script needs only Node.js 18 or later.

## Workflow

1. **Agree on the object.** Settle what it is, its size and its style from the request. Choose
   sensible values yourself and say which ones you chose. Ask only when the answer changes the model.
2. **Plan the slices.** Go from the ground up and write down which layers belong to which part, for
   example: wheels 0-5, floor 2-4, body 4-8, windows 9-11, roof 12, sign 13-14. Good stacks change
   their outline from layer to layer. See [references/modelling.md](references/modelling.md) for sizes, colours and recipes.
3. **Write the model.** Start with `node <this folder>/scripts/stack.mjs new NAME --size 34x18x15`,
   which writes `models/NAME.mjs`. Then replace its `build` function.
4. **Build it.** `node <this folder>/scripts/stack.mjs build models/NAME.mjs`
5. **Look at it.** Open `out/NAME/preview.png` as an image. It shows the model from eight directions
   and every slice with its number. In a Fledgent session use `freehand look out/NAME/preview.png`.
6. **Judge and repeat.** Go through the checklist below and fix what is wrong. Expect three to five
   rounds. Never hand over a model you have not looked at.
7. **Hand over.** Say which files are for what, show the path to `viewer.html`, and name the size and
   the number of layers. Add code for the user's engine if there is a game to put it into: see
   [references/engines.md](references/engines.md).

## Checklist for the preview

- Would somebody who does not know the request name the object at once, also at 45 degrees?
- Is the outline different at the bottom, in the middle and at the top?
- Do neighbouring parts have clearly different brightness, not only another hue?
- Do left and right match where they should? Is the front easy to tell from the back?
- Does anything float, stick out by accident, or disappear behind a larger layer?
- Are lines that start with `CHECK:` in the output explained or fixed?

## The model file

```js
export default {
  size: [34, 18, 15], // length (x), width (y), layers (z)
  palette: { body: '#f2b632', glass: '#7fc7e0', tire: '#1d1f29' },
  shade: { side: 0.16, ground: 0.26 }, // false for the plain colours
  build(v) {
    v.box([1, 2, 4], [32, 15, 7], 'body', { round: 3 })
    v.cylinder({ at: [7, 3], from: 1, to: 2, radius: 3, axis: 'y' }, 'tire')
  },
}
```

The front points to the right (+x), which is angle 0 in most engines. `y` runs down in a slice, and
`z` 0 is the ground. Corners are included, so a box from 1 to 32 is 32 long.

| Call | What it does |
| --- | --- |
| `v.box(from, to, colour, { round })` | A block. `round` cuts its upright edges. |
| `v.cylinder({ at, from, to, radius, top, axis }, colour)` | Round, or a cone with `top`. `axis` is 'x', 'y' or 'z', and `at` its middle on the other two. |
| `v.ball(middle, radius, colour)` | A ball, or an egg with `[rx, ry, rz]`. |
| `v.slice(z, rows, key)` | One slice drawn with letters. `[from, to]` repeats it. |
| `v.each((x, y, z, now) => colour)` | Any formula. Return undefined to leave a voxel, null to clear it. |
| `v.set(x, y, z, colour)`, `v.get(x, y, z)` | A single voxel. |
| `v.mirror('y')` | Copies the upper half of every slice onto the lower one. |
| `v.clear(from, to)` | Cuts a hole. |

A colour is a name from the palette or `#rrggbb`. Later calls paint over earlier ones.

## What comes out

| File in `out/NAME` | For |
| --- | --- |
| `NAME.png` | The sheet for the game: all slices in one row, the ground on the left. |
| `NAME.json` | Slice size, number of layers, order and pivot. |
| `layers/NAME_00.png` ... | One file for each slice, 00 is the ground. |
| `preview.png` | Eight directions and all slices, for checking. |
| `preview.gif` | The model turning, for sharing. |
| `viewer.html` | Works offline in a browser: drag to turn, change spacing and tilt. |
| `NAME.vox` | The model with its plain colours, for MagicaVoxel. |

`stack.mjs import FILE.vox` renders a file made in MagicaVoxel in the same way. Options such as
`--spacing 2` and `--squash 0.7` change the previews only: they show how the stack looks with more
room between the layers, or with a lower camera.
