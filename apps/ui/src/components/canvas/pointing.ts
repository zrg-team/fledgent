/** Somebody who only crosses a node on the way to another one does not point at it. */
const rests = 45,
  /** Between two nodes is a gap. Nothing changes while the pointer goes over it. */
  gap = 90

/** A node with a name, together with the nodes and cards that it is a part of. */
type Named = { el: HTMLElement; id: string; all: Element[] }
type Way = { source: string; target: string }

const nothing: ReadonlySet<string> = new Set()
/** Sets a mark that the styles look for, or takes it off. */
function mark(el: Element, name: string, on: boolean) {
  if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on)
}

function around(el: Element) {
  const all: Element[] = []
  for (let at: Element | null = el; at; at = at.parentElement!.closest('[data-port], .node'))
    all.push(at)
  return all
}

/**
 * The node that somebody points at, and everything that is connected with it. It is shown by marks on
 * the nodes, which are set right here: in React the whole map would be drawn again for each node that
 * the pointer goes over.
 *
 * - `data-lit` is on the nodes that belong together, and on the cards they are a row of
 * - `data-chosen` is on the node whose details are open, and on its card
 * - `data-dim` is on all others while somebody points at a node
 */
export class Pointing {
  private room?: HTMLElement
  private over = ''
  private focused = ''
  private chosen = ''
  private named: Named[] = []
  private ways: readonly Way[] = []
  private timer = 0
  private next?: string
  private paused = false
  private listeners = new Set<() => void>()

  /** The node that stands out. One without wires can name several others that do so for it. */
  active = ''
  /** All that belongs to it. */
  lit = nothing

  follow = (tell: () => void) => {
    this.listeners.add(tell)
    return () => void this.listeners.delete(tell)
  }

  attach(room: HTMLElement, signal: AbortSignal) {
    this.room = room
    const by = (e: Event) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-port]') : null
      return el ? (el.dataset.stands ?? el.dataset.port!) : ''
    }
    room.addEventListener('pointerover', (e) => this.point(by(e)), { signal })
    room.addEventListener('pointerleave', () => this.point(''), { signal })
    room.addEventListener('focusin', (e) => this.focus(by(e)), { signal })
    room.addEventListener('focusout', () => this.focus(''), { signal })
  }
  detach() {
    clearTimeout(this.timer)
    this.room = undefined
    this.named = []
    this.over = this.focused = ''
    this.next = undefined
    this.active = ''
    this.lit = nothing
  }

  /** While the map moves, the nodes go past below the pointer. Nobody points at them. */
  pause(on: boolean) {
    if (on === this.paused) return
    this.paused = on
    if (!on && this.next !== undefined) this.point(this.next)
  }
  private point(id: string) {
    clearTimeout(this.timer)
    this.next = id === this.over ? undefined : id
    if (this.next === undefined || this.paused) return
    this.timer = window.setTimeout(
      () => {
        this.over = id
        this.next = undefined
        this.show()
      },
      id ? rests : gap,
    )
  }
  private focus(id: string) {
    if (id === this.focused) return
    this.focused = id
    this.show()
  }

  /** After nodes have come or gone, or have other wires. */
  update(els: Iterable<HTMLElement>, ways: readonly Way[], chosen: string) {
    this.chosen = chosen
    this.ways = ways
    this.named = Array.from(els, (el) => ({ el, id: el.dataset.port!, all: around(el) }))
    this.show()
  }
  /** Walks in each direction separately, so that a node never lights up those beside it. */
  private reach(from: string[], dir: keyof Way) {
    const ids = new Set(from),
      other = dir === 'source' ? 'target' : 'source'
    for (const id of ids) for (const way of this.ways) if (way[dir] === id) ids.add(way[other])
    return ids
  }
  private show() {
    const { room, chosen } = this
    if (!room) return
    const active = this.over || this.focused || chosen,
      near = !!(this.over || this.focused),
      from = active.split('\n')
    const lit = active
      ? new Set([...this.reach(from, 'source'), ...this.reach(from, 'target')])
      : nothing
    const of = (is: (id: string) => boolean) =>
      new Set(this.named.flatMap(({ id, all }) => (is(id) ? all : [])))
    const shines = of((id) => lit.has(id)),
      open = of((id) => !!chosen && id === chosen)
    for (const el of new Set(this.named.flatMap((x) => x.all))) {
      mark(el, 'data-lit', shines.has(el))
      mark(el, 'data-chosen', open.has(el))
    }
    for (const { el } of this.named) mark(el, 'data-dim', near && !shines.has(el))
    const same =
      active === this.active && lit.size === this.lit.size && [...lit].every((x) => this.lit.has(x))
    if (same) return
    this.active = active
    this.lit = lit
    for (const tell of this.listeners) tell()
  }
}
