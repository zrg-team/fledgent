# Drawing a stack in a game

The same idea everywhere: for each layer from the ground up, draw its slice turned by the angle of
the object around its middle, and move it up on the screen by `layer * spacing`. Turn off smoothing.

- Move straight up on the screen, whatever the angle of the object is.
- When the camera turns, add the angle of the camera to that of every object, and turn the positions
  of the objects around the camera, too.
- Sort the objects by the `y` of their position on the screen, the lowest last.
- With a scale of 3, one layer is 3 screen pixels high. Draw each slice once for each of these
  pixels, or gaps show between the layers.

## Canvas in the browser

```js
function drawStack(ctx, image, meta, x, y, angle, scale = 3) {
  ctx.imageSmoothingEnabled = false
  const { width: w, height: h, layers, spacing } = meta
  const copies = Math.max(1, Math.ceil(spacing * scale))
  for (let i = 0; i < layers; i++)
    for (let k = 0; k < copies; k++) {
      ctx.save()
      ctx.translate(Math.round(x), Math.round(y - i * spacing * scale - k))
      ctx.rotate(angle)
      ctx.drawImage(image, i * w, 0, w, h, (-w * scale) / 2, (-h * scale) / 2, w * scale, h * scale)
      ctx.restore()
    }
}
```

## Phaser

```js
this.load.spritesheet('taxi', 'taxi.png', { frameWidth: 34, frameHeight: 18 })
// create(): every layer once for each screen pixel of its height, or gaps show
const scale = 3
this.stack = Array.from({ length: 15 * scale }, (_, i) =>
  this.add.image(0, 0, 'taxi', Math.floor(i / scale)).setScale(scale),
)
// update()
this.stack.forEach((s, i) =>
  s.setPosition(x, y - i).setRotation(angle).setDepth(Math.round(y) + i / 1000),
)
```

Set `pixelArt: true` in the game config. The whole `y` in the depth keeps two objects that stand
close together from mixing their layers.

## Godot 4

```gdscript
@tool
extends Node2D
@export var sheet: Texture2D
@export var layers := 15
@export var spacing := 1.0

func _ready() -> void:
    texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    for i in layers:
        var s := Sprite2D.new()
        s.texture = sheet
        s.hframes = layers
        s.frame = i
        add_child(s)

func show_angle(angle: float) -> void:
    for i in get_child_count():
        var s := get_child(i) as Sprite2D
        s.position = Vector2(0, -i * spacing)
        s.rotation = angle
```

Turn the slices, not the node: a node that turns would also turn the direction in which they pile up.

## GameMaker

Import the sheet as a sprite with one frame for each slice and the origin in the middle.

```gml
for (var i = 0; i < image_number * image_yscale; i++)
    draw_sprite_ext(sprite_index, i div image_yscale, x, y - i, image_xscale, image_yscale, image_angle, c_white, 1);
```

Angles in GameMaker run against the clock. Negate the angle when it comes from another engine.

## Unity

Slice the sheet as a grid, filter mode Point, no compression. Give each slice a child object with a
SpriteRenderer, `sortingOrder = i` and a local position of `(0, i / pixelsPerUnit, 0)`. Turn the
children, not the parent. Angles run against the clock here, too.

## Other sheets

Not every tool uses the order of these sheets. MagicaVoxel, the stacking example of raylib and some
Godot addons stack the slices from top to bottom, with the roof first. For those, reverse the files in
`layers/` and join them one below the other. A front that points down instead of right needs 90
degrees more.

## An outline

Draw the finished stack into a texture and put the dark edge around that, once. An outline on every
slice turns into dark stripes on the sides.

## Cost

Every object needs as many draws as it has layers. For hundreds of objects, render each one once for
every 32 or 64 angles into a texture and draw that instead.
