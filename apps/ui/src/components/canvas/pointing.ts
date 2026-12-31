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
  private pin = ''
  private matches?: Set<string>
  private current?: string
  get filtered() {
    return !!this.matches
  }
  private groups = new Map<string, string[]>()
  private forward = new Map<string, string[]>()
  private back = new Map<string, string[]>()
  private timer = 0
  private next?: string
  private paused = false
  /** Where the pointer was when it moved for the last time. */
  private at?: { x: number; y: number }
  /** The node that has come to it since then. */
  private below?: string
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
    room.addEventListener('pointerover', (e) => this.enter(by(e), e), { signal })
    room.addEventListener('pointermove', this.move, { signal, passive: true })
    room.addEventListener('pointerleave', () => this.point(''), { signal })
    room.addEventListener(
      'focusin',
      (e) => {
        const button = e.target instanceof Element && e.target.closest('[data-pin]')
        this.focus(button && !button.matches(':focus-visible') ? '' : by(e))
      },
      { signal },
    )
    // Pinning a trace never has to re-render or measure the sheet.
    room.addEventListener(
      'click',
      (e) => {
        const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-pin]') : null
        if (!this.pin && !button) return
        const id = button?.dataset.port ?? ''
        this.pin = this.pin === id ? '' : id
        this.over = this.focused = ''
        clearTimeout(this.timer)
        this.next = this.below = undefined
        this.show()
      },
      { signal },
    )
    room.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !this.pin) return
        clearTimeout(this.timer)
        this.next = this.below = undefined
        this.pin = this.over = this.focused = ''
        this.show()
      },
      { signal },
    )
    room.addEventListener('focusout', () => this.focus(''), { signal })
  }
  detach() {
    clearTimeout(this.timer)
    this.room = undefined
    this.named = []
    this.pin = ''
    this.matches = this.current = undefined
    this.groups.clear()
    this.forward.clear()
    this.back.clear()
    this.over = this.focused = ''
    this.next = this.below = this.at = undefined
    this.active = ''
    this.lit = nothing
  }

  /**
   * While the map moves, the nodes go past below the pointer. Nobody points at them, and nothing steps
   * back: each node that does is a picture of its own, and all of them would have to be moved.
   */
  pause(on: boolean) {
    if (on === this.paused) return
    this.paused = on
    if (!on) return
    clearTimeout(this.timer)
    this.below = this.next ?? this.over
    this.next = undefined
    if (!this.over) return
    this.over = ''
    this.show()
  }
  /** A node that has come to the pointer, and not the other way around, waits until that moves. */
  private enter(id: string, { clientX: x, clientY: y }: PointerEvent) {
    const { at } = this
    if (this.paused || (at && at.x === x && at.y === y)) this.below = id
    else {
      this.below = undefined
      this.point(id)
    }
  }
  private move = ({ clientX: x, clientY: y }: PointerEvent) => {
    const { at, below, paused } = this
    if (at && at.x === x && at.y === y) return
    this.at = { x, y }
    if (paused || below === undefined) return
    this.below = undefined
    this.point(below)
  }
  private point(id: string) {
    if (this.filtered) return
    clearTimeout(this.timer)
    this.next = id === this.over ? undefined : id
    if (this.next === undefined) return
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
    if (this.filtered || id === this.focused) return
    this.focused = id
    this.show()
  }

  /** Keep a search trace steady while the pointer crosses unrelated nodes. */
  filter(ids?: string[], current?: string) {
    if (!ids && !this.filtered) return
    clearTimeout(this.timer)
    this.over = this.focused = ''
    this.next = this.below = undefined
    this.matches = ids && new Set(ids)
    this.current = current
    this.show()
  }

  /** After nodes have come or gone, or have other wires. */
  update(els: Iterable<HTMLElement>, ways: readonly Way[], chosen: string) {
    this.chosen = chosen
    this.forward.clear()
    this.back.clear()
    this.groups.clear()
    // Build each direction once when the topology changes, never on pointer movement.
    function add(map: Map<string, string[]>, from: string, to: string) {
      const list = map.get(from)
      if (list) list.push(to)
      else map.set(from, [to])
    }
    for (const { source, target } of ways) {
      add(this.forward, source, target)
      add(this.back, target, source)
    }
    this.named = Array.from(els, (el) => {
      const id = el.dataset.port!
      if (el.hasAttribute('data-group') && el.dataset.stands)
        this.groups.set(id, el.dataset.stands.split('\n'))
      return { el, id, all: around(el) }
    })
    if (this.pin && !this.named.some((item) => item.id === this.pin)) this.pin = ''
    this.show()
  }
  /** Walks in each direction separately, so that a node never lights up those beside it. */
  private reach(from: string[], edges: Map<string, string[]>) {
    const ids = new Set(from)
    for (const id of ids) for (const next of edges.get(id) ?? []) ids.add(next)
    return ids
  }
  private show() {
    const { room, chosen } = this
    if (!room) return
    const { matches, current } = this
    const active = matches ? (current ?? '') : this.over || this.focused || this.pin || chosen,
      near = !!(matches || this.over || this.focused || this.pin),
      from = matches
        ? [...matches].flatMap((id) => this.groups.get(id) ?? [id])
        : (this.groups.get(active) ?? active.split('\n'))
    const lit =
      active || matches
        ? new Set([...this.reach(from, this.forward), ...this.reach(from, this.back)])
        : new Set<string>()
    for (const [id, members] of this.groups) if (members.some((member) => lit.has(member))) lit.add(id)
    const searching = room.hasAttribute('data-filtered')
    if (searching || matches) mark(room, 'data-filtered', !!matches)
    for (const { id, el } of this.named) {
      if (searching || matches) {
        mark(el, 'data-match', !!matches?.has(id))
        mark(el, 'data-current-match', current === id)
      }
      if (el.hasAttribute('data-pin') && el.getAttribute('aria-pressed') !== String(this.pin === id))
        el.setAttribute('aria-pressed', String(this.pin === id))
    }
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
      searching === !!matches &&
      active === this.active &&
      lit.size === this.lit.size &&
      [...lit].every((x) => this.lit.has(x))
    if (same) return
    this.active = active
    this.lit = lit
    for (const tell of this.listeners) tell()
  }
}
