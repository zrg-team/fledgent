import type { Point } from './camera'

/** As long as the slow transition in canvas.css, so that the map and its nodes arrive together. */
export const moving = 460
const ease = 'cubic-bezier(0.3, 0, 0.1, 1)',
  /** What is new has no way behind it, so it starts fast. */
  arriving = 'cubic-bezier(0.2, 0.7, 0.2, 1)'
/** Several new nodes come one after the other, but the last one does not wait for long. */
const beat = 45,
  longest = 320
const leaving = 260,
  /** A line of text that fades would be in the way of the next one. */
  passing = 140
/** The border of a card is just outside of its edge, and stays while the card opens. */
const rim = 2
/** So many at once are another picture, and not something that has ended. */
const crowd = 24

/** Where a node was when it was last measured. */
export type Shot = {
  key: string
  el: HTMLElement
  /** The node it is in, which takes it along. */
  parent?: string
  /** Its place in that node, or on the map. */
  at: Point
  width: number
  height: number
}
export type Shots = Map<string, Shot>
/** A node on its way, and how far from its place it began. */
type Run = { run: Animation; by: Point }

const keyOf = ({ dataset: d }: HTMLElement) =>
  d.move !== undefined ? 'move ' + d.move : d.port !== undefined ? 'port ' + d.port : 'line ' + d.glide
/** Everything on a map that has a place of its own. */
export const placed = '[data-move], [data-port], [data-glide]'

/** Measures where the nodes are. `off` is how far one of them stands from its place in the page. */
export function shoot(sheet: HTMLElement, off: (el: HTMLElement) => Point | undefined): Shots {
  const bases = new Map<Element | null, Point>([[sheet, { x: 0, y: 0 }]])
  // These numbers do not count what moves a node, which is what is wanted here.
  function base(el: HTMLElement | null): Point {
    const known = bases.get(el)
    if (known || !el) return known ?? { x: 0, y: 0 }
    const { x, y } = base(el.offsetParent as HTMLElement | null)
    const at = { x: x + el.offsetLeft, y: y + el.offsetTop }
    bases.set(el, at)
    return at
  }
  const shots: Shots = new Map(),
    keys = new Map<Element, string>()
  for (const el of sheet.querySelectorAll<HTMLElement>(placed)) {
    const key = keyOf(el),
      around = el.parentElement!.closest<HTMLElement>(placed),
      parent = around ? keys.get(around) : undefined
    keys.set(el, key)
    const own = base(el),
      from = parent === undefined ? { x: 0, y: 0 } : base(around),
      { x, y } = off(el) ?? { x: 0, y: 0 }
    shots.set(key, {
      ...{ key, el, parent, width: el.offsetWidth, height: el.offsetHeight },
      at: { x: own.x - from.x + x, y: own.y - from.y + y },
    })
  }
  return shots
}
/** The place on the map. */
export function whole(shots: Shots, shot: Shot): Point {
  const at = { ...shot.at }
  for (let s = shot.parent; s !== undefined; ) {
    const next = shots.get(s)
    if (!next) break
    at.x += next.at.x
    at.y += next.at.y
    s = next.parent
  }
  return at
}

/**
 * How far something is from its place at this moment. The browser tells how much of each movement is
 * done, so nothing has to be measured. That would lay out the page again for every picture.
 */
export function offOf(ways: readonly Run[]): Point {
  const off = { x: 0, y: 0 }
  for (const { run, by } of ways) {
    // One that has ended tells nothing.
    const left = 1 - (run.effect?.getComputedTiming().progress ?? 1)
    off.x += by.x * left
    off.y += by.y * left
  }
  return off
}

/**
 * Moves the nodes of a map from one picture to the next: those that are still there glide, new ones
 * grow out of what they belong to, and the others fade. Only `transform` and `opacity` change, so
 * the page is not laid out again on the way.
 */
export class Motion {
  private readonly runs = new Map<Element, Run>()
  /** Something still moves. A busy computer can start a movement late. */
  get busy() {
    return this.runs.size > 0
  }

  /**
   * `ghosts` is the layer for what has left, and `held` stays where it is, below the pointer. Tells
   * for how long there is something to see. The map itself has moved up by `base` just now.
   */
  play(old: Shots, now: Shots, ghosts: HTMLElement, held?: Element, base = 0): number {
    let time = 0,
      order = 0
    /** How far the nodes around the held one take it along. */
    const carried = { x: 0, y: 0 }
    const loose = (s?: Shot) => !!s && 'loose' in s.el.dataset
    const fresh = (s?: Shot) => !!s && !old.has(s.key)
    for (const shot of now.values()) {
      const { el, at, key, parent, width, height } = shot
      if (el === held) continue
      const was = old.get(key),
        around = parent === undefined ? undefined : now.get(parent)
      if (!was) {
        // A new node brings along what is in it. What only holds others together lets them come.
        if (loose(shot) || (fresh(around) && !loose(around))) continue
        const delay = Math.min(order++ * beat, longest)
        this.enter(el, delay, 'glide' in el.dataset)
        time = Math.max(time, delay + moving)
        continue
      }
      let from = was.at
      if (was.parent !== parent) {
        // It belongs to another node now, and comes from where it was on the map.
        const a = whole(old, was),
          b = whole(now, shot)
        from = { x: a.x - b.x + at.x, y: a.y - b.y + at.y }
      }
      // What is in another node moves along with it.
      const by = { x: from.x - at.x, y: from.y - at.y + (parent === undefined ? base : 0) }
      const grown = loose(shot) || Math.abs(was.width - width) > 1 ? 0 : height - was.height
      const still = Math.abs(by.x) < 0.5 && Math.abs(by.y) < 0.5
      // One that is on its way to the right place goes on.
      if (still && grown < 5) continue
      const way = this.move(el, was.el, by, grown)
      time = Math.max(time, moving)
      if (held && el.contains(held)) {
        carried.x += way.x
        carried.y += way.y
      }
    }
    if (held && (carried.x || carried.y)) {
      this.stop(held)
      const back = `translate(${-carried.x}px, ${-carried.y}px)`
      this.run(held, [{ transform: back }, { transform: 'none' }], {
        x: -carried.x,
        y: -carried.y,
      })
    }
    const gone = [...old.values()].filter((s) => !now.has(s.key))
    if (gone.length <= crowd)
      for (const shot of gone)
        if (shot.parent === undefined || now.has(shot.parent)) this.leave(old, shot, ghosts)
    return time
  }
  /** The movements that take a node along: its own, and those of the nodes around it. */
  ways(el: Element | null, sheet: Element): Run[] {
    const all: Run[] = []
    if (this.runs.size)
      for (let at = el; at && at !== sheet; at = at.parentElement) {
        const way = this.runs.get(at)
        if (way) all.push(way)
      }
    return all
  }
  /** Ends every movement where it leads to. */
  end() {
    for (const { run } of this.runs.values()) run.cancel()
    this.runs.clear()
  }
  stop(el: Element) {
    this.runs.get(el)?.run.cancel()
    this.runs.delete(el)
  }
  private run(el: Element, frames: Keyframe[], by: Point, options: KeyframeAnimationOptions = {}) {
    const run = el.animate(frames, { easing: ease, duration: moving, ...options })
    this.runs.set(el, { run, by })
    run.onfinish = () => {
      if (this.runs.get(el)?.run === run) this.runs.delete(el)
    }
  }
  private move(el: HTMLElement, was: HTMLElement, by: Point, grown: number): Point {
    // One that is still moving goes on from where it is at this moment.
    if (this.runs.has(was)) {
      const { e, f } = new DOMMatrix(getComputedStyle(was).transform)
      by = { x: by.x + e, y: by.y + f }
      this.stop(was)
    }
    const from: Keyframe = { transform: `translate(${by.x}px, ${by.y}px)` },
      to: Keyframe = { transform: 'none' }
    if (grown >= 5) {
      // It opens at the speed at which the nodes below make room.
      const corner = getComputedStyle(el).borderRadius
      from.clipPath = `inset(-${rim}px -${rim}px ${grown - rim}px round ${corner})`
      to.clipPath = `inset(-${rim}px round ${corner})`
    }
    this.run(el, [from, to], by)
    return by
  }
  private enter(el: HTMLElement, delay: number, line: boolean) {
    const by = line ? { x: 0, y: -10 } : { x: -22, y: 0 }
    const from = { opacity: 0, transform: `translate(${by.x}px, ${by.y}px)` }
    this.run(el, [from, {}], by, { delay, fill: 'backwards', easing: arriving })
    if (line) return
    el.dataset.fresh = 'true'
    window.setTimeout(() => delete el.dataset.fresh, 1700)
  }
  /** React has taken the node away already, so a picture of it fades in its place. */
  private leave(old: Shots, shot: Shot, ghosts: HTMLElement) {
    const { x, y } = whole(old, shot),
      ghost = shot.el.cloneNode(true) as HTMLElement
    for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>(placed)])
      for (const name of ['move', 'port', 'glide', 'out', 'fresh', 'held', 'dim'])
        delete el.dataset[name]
    Object.assign(ghost.style, {
      ...{ position: 'absolute', left: x + 'px', top: y + 'px', margin: '0', translate: 'none' },
      ...{ width: shot.width + 'px', height: shot.height + 'px', zIndex: '' },
    })
    ghosts.append(ghost)
    const away = ghost.animate([{}, { opacity: 0, transform: 'scale(0.96)' }], {
      ...{ duration: shot.key.startsWith('line') ? passing : leaving },
      ...{ easing: 'ease-out', fill: 'forwards' },
    })
    away.onfinish = away.oncancel = () => ghost.remove()
  }
}

/**
 * For what gets another place with each picture. Something could be above or below it now, so Chrome
 * sorts all layers of the page again for each step, and with thirty sessions that takes half of the time
 * there is. It only trusts that nothing has changed for what has an animation of its place, because that
 * may be anywhere. So it gets one that rests and adds nothing. What this returns ends it.
 */
export function loosen(el: Element, how: 'transform' | 'translate' = 'transform') {
  const none = how === 'transform' ? 'translate(0px)' : '0px'
  const run = el.animate({ [how]: [none, none] }, { duration: 1e6, composite: 'add' })
  run.pause()
  return () => run.cancel()
}
