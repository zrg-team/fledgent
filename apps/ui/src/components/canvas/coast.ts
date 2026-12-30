import type { Point } from './camera'

/** A part of a way: how far, and how much larger, as a power of e. */
export type Step = Point & { zoom: number }
const none: Step = { x: 0, y: 0, zoom: 0 }

/** After so many milliseconds about two thirds of the way are done. */
const pace = 55
/** What is left of a way that nobody would see any more. */
const least = { way: 0.4, zoom: 0.0008 }
/** After a pause of the page, a map must not jump. */
const longest = 34

/** How much of the way is taken in one picture, after so many milliseconds. */
export const shareOf = (ms: number) => 1 - Math.exp(-Math.min(ms, longest) / pace)

/**
 * A mouse wheel turns in few large steps. The map takes each of them in many small ones that get slower
 * towards the end, so the eye can follow it. Turning on makes the way longer.
 */
export class Coast {
  private left = none
  private at: Point = { x: 0, y: 0 }
  private frame = 0
  private last = 0

  /** `go` moves the map, and gets the point below the pointer. */
  constructor(private readonly go: (step: Step, at: Point) => void) {}

  push({ x = 0, y = 0, zoom = 0 }: Partial<Step>, at: Point) {
    const { left } = this
    this.at = at
    this.left = { x: left.x + x, y: left.y + y, zoom: left.zoom + zoom }
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.step)
  }
  stop() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.left = none
  }
  private step = (now: number) => {
    const { x, y, zoom } = this.left,
      over = Math.hypot(x, y) < least.way && Math.abs(zoom) < least.zoom,
      share = over ? 1 : shareOf(Math.max(4, now - this.last))
    const part = { x: x * share, y: y * share, zoom: zoom * share }
    this.last = now
    this.left = { x: x - part.x, y: y - part.y, zoom: zoom - part.zoom }
    this.frame = over ? 0 : requestAnimationFrame(this.step)
    this.go(part, this.at)
  }
}
