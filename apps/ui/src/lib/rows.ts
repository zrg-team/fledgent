/** So many pixels before and after the visible part are drawn, too, and a third of it at least. */
const ahead = 900
/** After a jump only so many are drawn at first, because the picture waits for them. */
const bare = 120
/** The others follow when nothing has moved for this many milliseconds. */
const fill = 50
/** Turning the wheel is over after this many milliseconds. */
const rest = 140
/** This close to the end counts as the end. */
const near = 40
/** Rows further away than this are not kept for marked text, or for the keyboard. */
const marked = 400
const focused = 60

type Where = 'start' | 'middle' | 'near'
type Range = readonly [from: number, to: number]
/** How high a row will be. */
export type Guess = (i: number) => number

/**
 * Draws only the visible rows of a very long list. How high a row is becomes known when it is drawn
 * for the first time, and until then it is guessed. What the reader looks at never moves because of
 * that: a wrong guess is first made up for in the empty room above the rows (`drift`), and the
 * scroll bar follows when the wheel has come to rest.
 *
 * It works on two elements: `box` scrolls, and `list` has an empty element, the rows from `from`
 * to `to`, and another empty element.
 */
export class Rows {
  from = 0
  to = 30
  box: HTMLElement | null = null
  list: HTMLElement | null = null
  /** It is at the end and stays there when more comes. */
  follows: boolean
  /** Whether the last row is the end of everything, or more can be read after it. */
  whole = true
  /** What stays at the top of the box while the rows move covers so many pixels of them. */
  lid = 0
  /** There are other lists in the same box. What grows above this one is only made up for in it. */
  among = false

  private keys: readonly string[] = []
  private index = new Map<string, number>()
  /** Where each row starts, and at last where the list ends. */
  private starts: number[] = [0]
  private guess: Guess = () => 0
  private readonly sizes = new Map<string, number>()
  private drift = 0
  /** The scroll position and the room at the last look. */
  private top = 0
  private room = 0
  /** What is above the rows in the same box. */
  private lead = 0
  private placed = false
  /** The rows to draw next. Until then `from` and `to` are about those on the page. */
  private next?: Range
  private wanted?: { key: string; where: Where }
  private timer = 0
  /** Waits to draw the rows around those of a jump. */
  private filling = 0
  /** The rows on the page, as they were drawn last. */
  private there: readonly string[] = []
  private readonly watched = new Set<Element>()
  private watcher?: ResizeObserver

  constructor(
    /** Draws the rows again. `now` means before the next picture. */
    private readonly draw: (now: boolean) => void,
    /** Starts at the end, and stays there until the reader leaves it. */
    private readonly atEnd: boolean,
  ) {
    this.follows = atEnd
  }
  readonly setBox = (el: HTMLElement | null) => {
    this.box = el
  }
  readonly setList = (el: HTMLElement | null) => {
    this.list = el
  }

  /** The rows as they are now. Called while the page is drawn. */
  set(keys: readonly string[], guess: Guess) {
    this.guess = guess
    if (keys === this.keys) {
      if (this.next) [this.from, this.to] = this.next
      this.next = undefined
      return
    }
    const old = this.keys,
      first = this.first(),
      at = (this.starts[first] ?? 0) + this.drift
    this.keys = keys
    this.index = new Map(keys.map((key, i) => [key, i]))
    this.lay()
    // The first visible row that is still there keeps its place.
    let same = -1,
      moved = 0
    for (let i = first; i < Math.min(old.length, this.to) && same < 0; i++) {
      same = this.index.get(old[i]!) ?? -1
      if (same < 0) moved += this.sizes.get(old[i]!) ?? 0
    }
    // Whoever is at the very top stays there, and sees what comes first now.
    const atTop = !this.atEnd && !this.among && this.top <= 1
    if (same < 0 || atTop) this.drift = 0
    else this.drift = at + moved - this.starts[same]!
    if (this.follows || !this.room) {
      const size = Math.max(10, this.to - this.from)
      if (this.follows) [this.from, this.to] = [Math.max(0, keys.length - size), keys.length]
      else [this.from, this.to] = [0, Math.min(size, keys.length)]
    }
    if (this.room) [this.from, this.to] = this.range(ahead)
    this.next = undefined
  }
  /** Shows a row. `near` leaves everything as it is when the row can be seen already. */
  show(key: string, where: Where) {
    this.wanted = { key, where }
    this.follows = false
    this.draw(false)
  }
  end() {
    this.follows = true
    this.draw(false)
  }
  /** How much is left before the first visible row and after the last one. */
  left() {
    const y = this.top - this.lead - this.drift
    return { start: y, end: (this.starts.at(-1) ?? 0) - y - this.room }
  }

  watch(changed: () => void) {
    const box = this.box!
    const scrolled = () => {
      this.scrolled()
      changed()
    }
    box.addEventListener('scroll', scrolled, { passive: true })
    this.watcher = new ResizeObserver(() => {
      this.drawn()
      changed()
    })
    this.watcher.observe(box)
    return () => {
      box.removeEventListener('scroll', scrolled)
      clearTimeout(this.timer)
      clearTimeout(this.filling)
      this.watcher?.disconnect()
      this.watched.clear()
    }
  }
  private scrolled() {
    const box = this.box!,
      top = box.scrollTop
    // Only the reader leaves the end. That the text grows does not count.
    const up = top < this.top - 1,
      atEnd = this.whole && box.scrollHeight - top - this.room < near
    this.follows = this.atEnd && (atEnd || (this.follows && !up))
    this.top = top
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.settle(), rest)
    clearTimeout(this.filling)
    this.filling = 0
    if (!this.cover()) return
    // After a jump with the scroll bar nothing of the new place is there yet.
    const first = this.first(),
      jump = first < this.from || first >= this.to
    if (jump) {
      this.next = this.range(bare)
      this.filling = window.setTimeout(() => this.fill(), fill)
    }
    this.draw(jump)
  }
  private fill() {
    this.filling = 0
    if (this.box?.isConnected && this.cover()) this.draw(false)
  }
  /** What can be seen is there, and the rest is on its way. */
  private waits() {
    const [from, to] = this.range(0)
    return !!this.filling && this.from <= from && this.to >= to
  }

  /** After every change of the page: measures, puts everything into its place, and draws the rest. */
  drawn() {
    const { box, list, watcher } = this
    if (!box || !list) return
    this.room = box.clientHeight
    // While it is hidden nothing has a size.
    if (!this.room) return
    const rows = [...list.children].slice(1, -1)
    for (const el of this.watched)
      if (!el.isConnected) {
        this.watched.delete(el)
        watcher?.unobserve(el)
      }
    for (const el of rows)
      if (!this.watched.has(el)) {
        this.watched.add(el)
        watcher?.observe(el)
      }
    this.there = this.keys.slice(this.from, this.to)
    // Without its empty room the list would be too short for a moment, and scroll.
    this.space()
    const inner = list.getBoundingClientRect(),
      outer = box.getBoundingClientRect()
    this.top = box.scrollTop
    const lead = inner.top - outer.top - box.clientTop + this.top
    // Something above the rows has come or gone.
    const inside = !this.among || this.lead < this.top
    const moved = this.placed && inside ? lead - this.lead : 0
    this.lead = lead
    this.placed = true
    if (!this.follows) this.top += moved
    this.measure(rows)
    if (this.wanted && !this.index.has(this.wanted.key)) this.wanted = undefined
    if (this.wanted) this.aim(this.wanted)
    else if (this.follows) {
      this.drift = 0
      this.space()
      this.go(Infinity)
    } else {
      const start = this.starts[this.from]! + this.drift
      if (start < 0 || (!this.from && start)) this.settle()
      else this.space()
      if (Math.abs(moved) > 0.5) this.go(this.top)
    }
    if (this.waits()) return
    if (this.cover()) this.draw(false)
    else this.wanted = undefined
  }
  /** Puts the wanted row where it should be. */
  private aim({ key, where }: { key: string; where: Where }) {
    const i = this.index.get(key)!
    const { lid } = this,
      start = this.starts[i]!,
      size = this.starts[i + 1]! - start,
      seen = this.top - this.lead - this.drift
    this.drift = 0
    this.space()
    const spare = this.room - lid - size
    let to = seen
    if (where === 'start' || spare < 24) to = start - lid - 12
    else if (where === 'middle') to = start - lid - spare / 3
    else if (start < seen + lid + 8) to = start - lid - 8
    else if (start + size > seen + this.room - 8) to = start + size - this.room + 8
    this.go(to + this.lead)
  }
  /** Lets the scroll bar make up for wrong guesses. */
  private settle() {
    const { drift } = this
    if (!drift || !this.room) return
    this.drift = 0
    this.space()
    this.go(this.top - drift)
  }
  private go(to: number) {
    const box = this.box!
    box.scrollTop = Math.min(to, 1e9)
    this.top = box.scrollTop
  }
  /** Sets the empty room before and after the rows. */
  private space() {
    const { list, starts, from, to } = this
    const set = (el: Element | null | undefined, size: number) => {
      ;(el as HTMLElement).style.height = Math.max(0, size) + 'px'
    }
    set(list!.firstElementChild, starts[from]! + this.drift)
    set(list!.lastElementChild, starts.at(-1)! - starts[to]!)
  }
  private measure(rows: Element[]) {
    let changed = false
    const first = this.first(),
      before = this.starts[first] ?? 0
    rows.forEach((el, i) => {
      const key = this.keys[this.from + i]
      if (key === undefined) return
      const size = el.getBoundingClientRect().height
      const old = this.sizes.get(key)
      if (old !== undefined && Math.abs(old - size) < 0.1) return
      this.sizes.set(key, size)
      changed = true
    })
    if (!changed) return
    this.lay()
    this.drift += before - (this.starts[first] ?? 0)
  }
  private lay() {
    const { keys, sizes } = this
    let at = 0
    this.starts = [0]
    for (let i = 0; i < keys.length; i++) {
      at += sizes.get(keys[i]!) ?? this.guess(i)
      this.starts.push(at)
    }
  }
  /** The row at a place of the list. */
  private rowAt(y: number) {
    let low = 0,
      high = this.keys.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (this.starts[mid]! <= y) low = mid
      else high = mid - 1
    }
    return Math.max(0, low)
  }
  /** The first row that can be seen, optionally below a given offset in the viewport. */
  first(offset = 0) {
    return this.rowAt(this.top - this.lead - this.drift + offset)
  }
  /** Chooses other rows to draw when those on the page are not enough. */
  private cover() {
    const [from, to] = this.range(ahead / 3)
    if (this.from <= from && this.to >= to) {
      this.next = undefined
      return false
    }
    const old = this.next ?? [this.from, this.to]
    this.next = this.range(ahead)
    return this.next[0] !== old[0] || this.next[1] !== old[1]
  }
  /** The visible rows and those near them. */
  private range(more: number): Range {
    let y = this.top - this.lead - this.drift
    const goal = this.wanted && this.index.get(this.wanted.key)
    if (goal !== undefined) y = this.starts[goal]! - this.room / 3
    else if (this.follows) y = (this.starts.at(-1) ?? 0) - this.room
    let from = this.rowAt(y - more),
      to = Math.min(this.keys.length, this.rowAt(y + this.room + more) + 1)
    if (more === ahead || more === bare)
      for (const [i, most] of this.held()) {
        if (i < from && from - i < most) from = i
        if (i >= to && i - to < most) to = i + 1
      }
    return [from, to]
  }
  /** Rows that must stay: those of the marked text, and the one with the keyboard. */
  private held(): [number, number][] {
    const { list } = this
    if (!list) return []
    const mark = getSelection()
    const nodes: [Node | null, number][] = [[document.activeElement, focused]]
    if (mark && !mark.isCollapsed) nodes.push([mark.anchorNode, marked], [mark.focusNode, marked])
    return nodes.flatMap(([node, most]): [number, number][] => {
      if (!node || node === list || !list.contains(node)) return []
      let el: Node = node
      while (el.parentNode !== list) el = el.parentNode!
      const key = this.there[[...list.children].indexOf(el as Element) - 1]
      const i = key === undefined ? undefined : this.index.get(key)
      return i === undefined ? [] : [[i, most]]
    })
  }
}
