import { useEffect, useLayoutEffect, useRef } from 'react'

export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number, time: number) => void

/** Pictures that wait for their turn. Two dozen at once would hold up the page for a moment. */
const waiting = new Set<() => void>()
const each = 6
function paint() {
  const end = performance.now() + each
  for (const show of waiting) {
    waiting.delete(show)
    show()
    if (performance.now() > end) break
  }
  if (waiting.size) requestAnimationFrame(paint)
}
function paintSoon(show: () => void) {
  if (!waiting.size) requestAnimationFrame(paint)
  waiting.add(show)
}

/**
 * A canvas that is drawn again on every frame while it plays. `time` counts the milliseconds in
 * which it moved, so after a break the scene goes on where it was. `start` is the still picture.
 */
export function useScene(draw: Draw, playing: boolean, start = 0) {
  const canvas = useRef<HTMLCanvasElement>(null),
    time = useRef(start),
    latest = useRef(draw)
  latest.current = draw
  // Only mounted covers need a canvas. ResizeObserver gives us the layout size
  // without forcing a layout read on each animation frame.
  const size = useRef({ width: 0, height: 0 })
  function show() {
    const el = canvas.current
    const { width, height } = size.current
    if (!el || !width || !height) return
    const w = Math.round(width * devicePixelRatio),
      h = Math.round(height * devicePixelRatio)
    if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h })
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    latest.current(ctx, w, h, time.current)
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      size.current = entry.contentRect
      paintSoon(show)
    })
    observer.observe(canvas.current!)
    return () => {
      observer.disconnect()
      waiting.delete(show)
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      frame = requestAnimationFrame(function step(now) {
        time.current += Math.max(0, Math.min(50, now - last))
        last = now
        show()
        frame = requestAnimationFrame(step)
      })
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return { canvas, show, time }
}
