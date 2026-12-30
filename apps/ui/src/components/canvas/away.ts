import type { Box, Size, View } from './camera'
import { whole, type Shots } from './motion'

/** A node this far outside of the room is drawn already, in points of the screen. */
const early = 240

/** The part of the map that is in the room, with some more around it. */
const seen = ({ x, y, zoom }: View, { width, height }: Size, more = early): Box => ({
  left: (-x - more) / zoom,
  top: (-y - more) / zoom,
  right: (width - x + more) / zoom,
  bottom: (height - y + more) / zoom,
})
/** All of the map that is seen on the way from one view to the other. */
function between(from: View, to: View, room: Size, more?: number): Box {
  const [a, b] = [seen(from, room, more), seen(to, room, more)]
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }
}
const meets = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/**
 * The nodes that are far outside of the room. A map that moves is one large picture for the browser, and
 * it would put all of them together with each step. `data-away` leaves them out, and lib/calm.ts lets
 * everything on them rest. They keep their place, and the keyboard still reaches them.
 *
 * One that comes near is shown at once, and with it all that are up to a whole room further: each time
 * the browser sorts everything on the map again. Those that are left behind go when the map stands still.
 */
export class Away {
  private boxes = new Map<HTMLElement, Box>()
  private hidden = new Set<HTMLElement>()

  /** After nodes have come, gone or changed their place. */
  measure(shots: Shots) {
    this.boxes = new Map()
    for (const shot of shots.values()) {
      if (shot.el.dataset.port === undefined) continue
      const { x, y } = whole(shots, shot)
      this.boxes.set(shot.el, { left: x, top: y, right: x + shot.width, bottom: y + shot.height })
    }
    for (const el of this.hidden) if (!this.boxes.has(el)) this.hidden.delete(el)
  }
  has(el: HTMLElement) {
    return this.hidden.has(el)
  }
  /** Shows what is in view now, or on the way there. Tells whether there was anything. */
  show(from: View, to: View, room: Size): boolean {
    const before = this.hidden.size
    if (!before) return false
    const near = between(from, to, room)
    if (![...this.hidden].some((el) => meets(this.boxes.get(el)!, near))) return false
    const ahead = between(from, to, room, early + Math.max(room.width, room.height))
    for (const el of this.hidden) if (meets(this.boxes.get(el)!, ahead)) this.open(el)
    return this.hidden.size < before
  }
  /** Leaves out what is far away. Tells whether that is more than before. */
  hide(view: View, room: Size): boolean {
    const here = seen(view, room),
      before = this.hidden.size
    for (const [el, box] of this.boxes) {
      if (this.hidden.has(el) || meets(box, here)) continue
      this.hidden.add(el)
      el.dataset.away = ''
    }
    return this.hidden.size > before
  }
  /** Shows all that somebody takes along. */
  free(all: Element) {
    for (const el of this.hidden) if (all.contains(el)) this.open(el)
  }
  clear() {
    for (const el of this.hidden) this.open(el)
    this.boxes.clear()
  }
  private open(el: HTMLElement) {
    this.hidden.delete(el)
    delete el.dataset.away
  }
}
