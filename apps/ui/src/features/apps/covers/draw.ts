/** Small helpers for the scenes that are drawn on a canvas of 320 by 180. */
export type Ctx = CanvasRenderingContext2D
export type Point = readonly [number, number]

export const clamp = (n: number, from = 0, to = 1) => Math.max(from, Math.min(to, n))
export const mix = (a: number, b: number, part: number) => a + (b - a) * part
/** How far something is between two moments: 0 before, 1 after, and gentle at both ends. */
export function part(t: number, from: number, to: number) {
  const x = clamp((t - from) / (to - from))
  return x * x * (3 - 2 * x)
}
/** The same number for the same input, between 0 and 1. */
export function chance(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  c.fillStyle = fill
  c.beginPath()
  c.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.min(r, Math.max(0, w) / 2, Math.max(0, h) / 2))
  c.fill()
}
export function dot(c: Ctx, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
  c.fill()
}
export function shape(c: Ctx, points: Point[], fill: string) {
  c.fillStyle = fill
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fill()
}
export function line(c: Ctx, points: Point[], width: number, color: string) {
  c.strokeStyle = color
  c.lineWidth = width
  c.lineCap = c.lineJoin = 'round'
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
}
/** Lines of a text that nobody has to read. */
export function words(
  c: Ctx,
  x: number,
  y: number,
  widths: number[],
  color: string,
  gap = 8,
  high = 3.6,
) {
  widths.forEach((w, i) => box(c, x, y + i * gap, w, high, high / 2, color))
}
export function digits(
  c: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'center',
) {
  c.fillStyle = color
  c.font = `700 ${size}px system-ui, sans-serif`
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillText(value, x, y)
}
/** Draws something moved, turned or larger, and puts everything back afterwards. */
export function at(c: Ctx, x: number, y: number, paint: () => void, turn = 0, scale = 1, alpha = 1) {
  c.save()
  c.translate(x, y)
  c.rotate(turn)
  c.scale(scale, scale)
  c.globalAlpha *= alpha
  paint()
  c.restore()
}
export function shadow(c: Ctx, paint: () => void, blur = 14, down = 6, color = '#00000055') {
  c.save()
  c.shadowColor = color
  // Shadows do not grow with the canvas by themselves.
  const scale = c.getTransform().a
  c.shadowBlur = blur * scale
  c.shadowOffsetY = down * scale
  paint()
  c.restore()
}
/** The pointer of the mouse, with its tip at 0, 0. */
export function pointer(c: Ctx, x: number, y: number, down = 0) {
  at(
    c,
    x,
    y,
    () => {
      c.beginPath()
      for (const [px, py] of [
        [0, 0],
        [0, 15],
        [3.8, 11.6],
        [6.4, 17.4],
        [9.2, 16.2],
        [6.7, 10.6],
        [11.6, 10.4],
      ] as const)
        c.lineTo(px, py)
      c.closePath()
      c.fillStyle = '#fff'
      c.strokeStyle = '#1b2026'
      c.lineWidth = 1.2
      c.fill()
      c.stroke()
    },
    0,
    1 - down * 0.14,
  )
}
