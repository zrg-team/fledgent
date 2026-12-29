import { shape, type Ctx, type Point } from './draw'

/** A block that stands on the ground: middle, half size, height above the ground, colour. */
export type Block = { x: number; y: number; w: number; d: number; from?: number; to: number; hue: number; sat: number; light: number } // prettier-ignore
export type View = { turn: number; tilt: number; size: number; cx: number; cy: number }

export function projector({ turn, tilt, size, cx, cy }: View) {
  const cos = Math.cos(turn),
    sin = Math.sin(turn)
  return (x: number, y: number, z: number): Point => [
    cx + (x * cos - y * sin) * size,
    cy + (x * sin + y * cos) * size * tilt - z * size * Math.sqrt(1 - tilt * tilt),
  ]
}
/** Blocks from far to near. Only the two sides and the top that can be seen are drawn. */
export function blocks(
  c: Ctx,
  all: Block[],
  view: View,
  top?: (block: Block, corners: Point[]) => void,
) {
  const to = projector(view),
    cos = Math.cos(view.turn),
    sin = Math.sin(view.turn)
  const far = (b: Block) => b.x * sin + b.y * cos
  for (const b of [...all].sort((a, b) => far(a) - far(b) || (a.from ?? 0) - (b.from ?? 0))) {
    const from = b.from ?? 0,
      ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [b.x + x! * b.w, b.y + y! * b.d] as const) // prettier-ignore
    ring.forEach(([x, y], i) => {
      const [x2, y2] = ring[(i + 1) % 4]!
      // The side looks to the outside. It can be seen when that is towards the viewer.
      const nx = y2 - y,
        ny = x - x2,
        long = Math.hypot(nx, ny) || 1
      const towards = (nx * sin + ny * cos) / long
      if (towards <= 0) return
      const side = (nx * cos - ny * sin) / long
      shape(c, [to(x, y, from), to(x2, y2, from), to(x2, y2, b.to), to(x, y, b.to)], `hsl(${b.hue} ${b.sat}% ${b.light * (0.7 - side * 0.2)}%)`) // prettier-ignore
    })
    const lid = ring.map(([x, y]) => to(x, y, b.to))
    shape(c, lid, `hsl(${b.hue} ${b.sat}% ${b.light}%)`)
    top?.(b, lid)
  }
}
