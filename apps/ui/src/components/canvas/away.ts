import type { Box, Size, View } from './camera'
import { whole, type Shots } from './motion'

/** A node this far outside of the room is drawn already, in points of the screen. */
const early = 240

/** The part of the map that is in the room, with some more around it. */
const seen = ({ x, y, zoom }: View, { width, height }: Size): Box => ({
  left: (-x - early) / zoom,
  top: (-y - early) / zoom,
  right: (width - x + early) / zoom,
  bottom: (height - y + early) / zoom,
})
const meets = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/**
 * The nodes that are far outside of the room. A map that moves is one large picture for the browser, and
 * it would put all of them together with each step. `data-away` leaves them out, and lib/calm.ts lets
 * everything on them rest. They keep their place, and the keyboard still reaches them.
 *
 * One that comes near is shown at once. Those that are left behind go when the map stands still.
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
  /** Shows what is in view now, or on the way there. */
  show(from: View, to: View, room: Size) {
    if (!this.hidden.size) return
    const [a, b] = [seen(from, room), seen(to, room)]
    const way = {
      left: Math.min(a.left, b.left),
      top: Math.min(a.top, b.top),
      right: Math.max(a.right, b.right),
      bottom: Math.max(a.bottom, b.bottom),
    }
    for (const el of this.hidden) if (meets(this.boxes.get(el)!, way)) this.open(el)
  }
  hide(view: View, room: Size) {
    const here = seen(view, room)
    for (const [el, box] of this.boxes) {
      if (this.hidden.has(el) || meets(box, here)) continue
      this.hidden.add(el)
      el.dataset.away = ''
    }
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
