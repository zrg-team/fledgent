import { at, type Ctx } from './draw'

// Only constant outlines are stored here. Moving pieces use the canvas transform.
const paths = new Map<string, Path2D>()
export function art(c: Ctx, d: string, fill: string | CanvasGradient, edge?: string, width = 1) {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  c.fillStyle = fill
  c.fill(path)
  if (edge) {
    c.lineJoin = 'round'
    c.lineWidth = width
    c.strokeStyle = edge
    c.stroke(path)
  }
}

export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  c.fillStyle = fill
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
}

export function light(c: Ctx, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

export function shade(c: Ctx, top: number, bottom: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, bottom)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

export function spark(c: Ctx, x: number, y: number, size: number, color = '#fffbc5') {
  at(c, x, y, () => art(c, 'M0 -1L.2 -.2L.8 0L.2 .2L0 1L-.2 .2L-.8 0L-.2 -.2Z', color), 0, size)
}
