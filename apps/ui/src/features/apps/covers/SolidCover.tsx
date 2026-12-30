import type { CoverProps } from './types'
import { useScene, type Draw } from './useScene'

const sides = 30,
  rows = 34,
  tilt = 0.4
/** The outline of a vase, from the foot up. */
const outline = (part: number) =>
  0.34 + 0.3 * Math.sin(part * 2.5 + 0.25) ** 2 - 0.16 * part ** 6 + (part > 0.93 ? 0.09 : 0)

/** A vase that grows layer by layer while it turns, as on a 3D printer. */
const draw: Draw = (ctx, w, h, time) => {
  const size = Math.min(w / 3.1, h / 1.75),
    cx = w / 2,
    foot = h * 0.84
  const turn = time * 0.0006,
    // Prints for five seconds, then shows the result for three.
    part = Math.min(1, (time % 8000) / 5000),
    done = part * rows
  ctx.lineWidth = Math.max(1, w / 640)
  ctx.strokeStyle = '#ffffff1f'
  const shadow = ctx.createRadialGradient(cx, foot, 0, cx, foot, size * 0.74)
  shadow.addColorStop(0, '#060d20d9')
  shadow.addColorStop(1, '#060d2000')
  ctx.save()
  ctx.translate(0, foot * (1 - tilt))
  ctx.scale(1, tilt)
  ctx.fillStyle = shadow
  ctx.fillRect(0, 0, w, h * 2)
  ctx.restore()
  // The plate
  for (let i = -4; i <= 4; i++) {
    const at = (a: number, b: number) =>
      [
        cx + (a * Math.cos(0.5) - b * Math.sin(0.5)) * size * 0.27,
        foot + (a * Math.sin(0.5) + b * Math.cos(0.5)) * size * 0.27 * tilt,
      ] as const
    ctx.beginPath()
    ctx.moveTo(...at(i, -4))
    ctx.lineTo(...at(i, 4))
    ctx.moveTo(...at(-4, i))
    ctx.lineTo(...at(4, i))
    ctx.stroke()
  }
  const point = (row: number, side: number) => {
    const part = row / rows,
      twist = part * 1.5
    const a = (side / sides) * Math.PI * 2 + turn + twist
    // Six soft folds run up the side.
    const r = outline(part) * size * (1 + 0.055 * Math.cos((side / sides) * Math.PI * 2 * 6))
    return [cx + Math.cos(a) * r, foot + Math.sin(a) * r * tilt - part * size * 1.16, a] as const
  }
  for (let row = 0; row < Math.floor(done); row++)
    for (const front of [false, true])
      for (let side = 0; side < sides; side++) {
        const p = point(row, side),
          q = point(row, side + 1),
          s = point(row + 1.05, side + 1),
          u = point(row + 1.05, side)
        const facing = Math.sin((p[2] + q[2]) / 2)
        if (facing > 0 !== front) continue
        const light = front
          ? 42 +
            24 * Math.cos((p[2] + q[2]) / 2 - 2.2) +
            9 * Math.sin(((side + 0.5) * Math.PI * 12) / sides) +
            (row % 2) * 2
          : 21 + (row % 2) * 2
        ctx.fillStyle = `hsl(${172 + row * 1.4} 69% ${light}%)`
        ctx.beginPath()
        ctx.moveTo(p[0], p[1])
        ctx.lineTo(q[0], q[1])
        ctx.lineTo(s[0], s[1])
        ctx.lineTo(u[0], u[1])
        ctx.fill()
        ctx.strokeStyle = ctx.fillStyle
        ctx.lineWidth = 0.5
        ctx.closePath()
        ctx.stroke()
      }
  if (part === 1) return
  // The nozzle follows the edge of the newest layer.
  const [x, y] = point(done, (time * 0.03) % sides),
    n = size * 0.075
  ctx.fillStyle = '#ffcf6b'
  ctx.beginPath()
  ctx.arc(x, y, n * 0.42, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#57647d'
  ctx.fillRect(x - n * 0.66, 0, n * 1.32, Math.max(0, y - n * 3.4))
  ctx.fillStyle = '#ffc55a'
  ctx.fillRect(x - n * 1.55, y - n * 4.2, n * 3.1, n * 1.5)
  ctx.fillStyle = '#d7dde0'
  ctx.beginPath()
  ctx.moveTo(x, y - n * 0.3)
  ctx.lineTo(x + n, y - n * 1.7)
  ctx.lineTo(x + n, y - n * 2.7)
  ctx.lineTo(x - n, y - n * 2.7)
  ctx.lineTo(x - n, y - n * 1.7)
  ctx.fill()
}

export function SolidCover({ playing }: CoverProps) {
  const { canvas } = useScene(draw, playing, 3950)
  return <canvas ref={canvas} className="coverCanvas" />
}
