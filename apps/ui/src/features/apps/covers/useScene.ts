import { useEffect, useRef } from 'react'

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
  function show() {
    const el = canvas.current,
      ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const w = Math.round(el.clientWidth * devicePixelRatio),
      h = Math.round(el.clientHeight * devicePixelRatio)
    if (!w || !h) return
    if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h })
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    latest.current(ctx, w, h, time.current)
  }
  useEffect(() => {
    const el = canvas.current!
    let near = false,
      stale = true
    const draw = () => {
      if (near && stale) paintSoon(ready)
    }
    const ready = () => {
      stale = false
      show()
    }
    const size = new ResizeObserver(() => {
      stale = true
      draw()
    })
    // A row that nobody has scrolled to yet is drawn shortly before it is seen. An older browser
    // does not know this margin and draws it when it is seen.
    const early: IntersectionObserverInit & { scrollMargin: string } = { scrollMargin: '300px' }
    const place = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting
      draw()
    }, early)
    size.observe(el)
    place.observe(el)
    return () => {
      size.disconnect()
      place.disconnect()
      waiting.delete(ready)
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    let last = performance.now(),
      frame = requestAnimationFrame(function step(now) {
        time.current += Math.min(50, now - last)
        last = now
        show()
        frame = requestAnimationFrame(step)
      })
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return { canvas, show, time }
}
