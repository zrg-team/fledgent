import type { Ctx } from './draw'
import type { CoverProps } from './types'
import { useScene, type Draw } from './useScene'

/**
 * A scene that is one function of the time in seconds, on a canvas of 320 by 180. `start` is the
 * moment that a still picture shows.
 */
export function painted(paint: (c: Ctx, t: number) => void, start: number) {
  const draw: Draw = (ctx, w, h, time) => {
    const scale = Math.max(w / 320, h / 180)
    ctx.setTransform(scale, 0, 0, scale, (w - 320 * scale) / 2, (h - 180 * scale) / 2)
    paint(ctx, time / 1000)
  }
  return function Painted({ playing }: CoverProps) {
    const { canvas } = useScene(draw, playing, start * 1000)
    return <canvas ref={canvas} className="coverCanvas" />
  }
}
