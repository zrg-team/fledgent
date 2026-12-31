import { hush } from '../../lib/calm'
import { Away } from './away'
import {
  between,
  drag,
  fitting,
  keep,
  margin,
  reveal,
  scroll,
  settle,
  zoomAt,
  type Box,
  type Point,
  type Size,
  type View,
} from './camera'
import { Coast } from './coast'
import { dodge } from './dodge'
import { loosen, Motion, moving, offOf, shoot, type Shots } from './motion'
import { inOrder, turnFor, turnOf } from './order'
import { readOrder, readPlaces, saveOrder, savePlaces, type Places } from './places'
import { Pointing } from './pointing'
import { pathOf, route, type Curve } from './route'

export type Link = Curve & {
  source: string
  target: string
  /** Not in use yet, such as sessions that have taught nothing so far. */
  planned: boolean
  /** It has come while somebody was looking, so it draws itself. */
  fresh: boolean
  d: string
}
export const keyOf = ({ source, target }: Pick<Link, 'source' | 'target'>) => source + '-' + target
/** A node with a name, and what its wires end at. */
type Port = {
  id: string
  el: HTMLElement
  anchor: Element
  card: HTMLElement | null
  /** The outermost node it is in. */
  row: string
  out: string[]
}
/**
 * Where the wires of a node end: `box` at this moment, and `rest` when it has arrived. `ways` are the
 * movements that take it there. `row` is one of several in a card.
 */
type End = {
  el: HTMLElement
  box: Box
  rest: Box
  ways: ReturnType<Motion['ways']>
  row: boolean
  out: string[]
  /** Its place among the nodes above and below it that have several wires. */
  nth: number
}
/** The parts of a map in the page. */
type Parts = { room: HTMLElement; dots: HTMLElement; sheet: HTMLElement; ghosts: HTMLElement }
/** What the buttons of a map show. */
type State = { percent: number; moved: boolean }

/** The columns of a map get no narrower than this. In less room the map is drawn smaller. */
const narrowest = 880,
  widest = 1650,
  /** Below this a map says so to its styles, because names need the room that numbers take. */
  roomy = 1180
/** Smaller text is hard to read. From here on a map starts with a part of it out of view. */
const readable = 0.7,
  /** The same for a map that somebody has made wider. */
  spread = 0.5
/** A press that moves less than this is a click. */
const slack = 4
/** Dropped this near to where it was at first, a node goes back to its column. */
const magnet = 9
/**
 * On a live map a node this near to its column has its turn in it, and one that is further away is
 * free. Leaving takes a bit more than coming back.
 */
const beside = { in: 48, out: 72 },
  /** The same above and below the column. */
  beyond = { in: 20, out: 40 },
  /** The room around a free node on a live map. */
  air = 10,
  /** Dropped this near to the edge of its column, a free node is in line with it. */
  flush = 24
/** A node that is dragged this near to the edge takes the map along. */
const rim = 26
/** One press of an arrow key. */
const stride = { map: 60, node: 12 }
/** As long as the transition in canvas.css. */
const gliding = 220
/** A map settles for so long after it has opened. Nothing moves until then. */
const settling = 500
/** As long as a wire needs to fade in canvas.css. */
const fading = 240
/** So long after its last movement the map stands still. */
const resting = 140
/** What nobody sees is left out only after this. Somebody who scrolls often goes on, or back. */
const lingering = 1000
/** So often a number follows a map that moves. It is painted together with all that is around it. */
const counting = 120
/** Somebody who moves a map for longer than this gets its news in between. */
const patience = 2000
/** A wheel that turns by so much at once is one of a mouse. A touchpad sends many small steps. */
const notch = 40
/** The dots of the background go on this far outside of the room, so that they can move with the map. */
const skirt = 64

const shifted = ({ left, top, right, bottom }: Box, { x, y }: Point): Box => ({
  ...{ left: left + x, top: top + y, right: right + x, bottom: bottom + y },
})

function outermost(el: HTMLElement) {
  let id = ''
  for (let at = el.closest<HTMLElement>('[data-move]'); at; )
    [id, at] = [at.dataset.move!, at.parentElement!.closest<HTMLElement>('[data-move]')]
  return id
}

/** A node that can be moved. Those inside another one move along with it. */
type Piece = {
  id: string
  el: HTMLElement
  /** The node it is in. The others belong to the map itself. */
  frame?: Piece
  /** Its place in the column. A free one of a live map has none, and this is the corner. */
  slot: Point
  /** How far it is from there. */
  off: Point
}
/** Draws along the wires. It gets those that have changed, or nothing when all may have. */
type Draw = (changed?: ReadonlySet<string>) => void
/** What somebody has made of a map: free nodes, and on a live one also the turns in the columns. */
type Layout = { places: Places; order: readonly string[] }
type Held =
  | { what: 'map'; pointer: number; last: Point }
  | {
      what: 'node'
      pointer: number
      piece: Piece
      /** The part of the map below the pointer, and where on the map the node was at that moment. */
      from: Point
      at: Point
      last: Point
      before: Layout
    }

/**
 * A map that can be moved, zoomed and rearranged. A node names itself in `data-port` and lists its
 * targets in `data-out`; a `~` after a target marks a connection that is not in use yet. What
 * carries `data-move` can be dragged anywhere, and stays there. All other nodes keep the place that
 * the styles give them.
 *
 * Moving happens here and not in React, so only the wires are drawn again. When nodes come, go or get
 * larger, the others glide to their new places.
 *
 * On a `live` map they do so by themselves all the time, so it has to stay tidy without anybody's
 * help. A node that is dragged along its column changes its turn there. One that is put elsewhere is
 * free: the column closes up behind it, and it steps aside while something else needs its place.
 */
export class CanvasBoard {
  /** The room of the last map. The next one has the same, so it can be laid out for it at once. */
  private static last?: Size
  private room?: HTMLElement
  private dots?: HTMLElement
  private sheet?: HTMLElement
  private size: Size = { width: 0, height: 0 }
  private view: View = { x: Infinity, y: Infinity, zoom: 1 }
  /** The whole width in view at a readable size. It stays like that until somebody moves the map. */
  private atHome = true
  private homeZoom = 1
  private pieces: Piece[] = []
  private ports: Port[] = []
  private ends = new Map<string, End>()
  /** The part of the map that has nodes, until one of them moves. */
  private whole?: Box
  private places: Places
  private order: readonly string[]
  private history: Layout[] = []
  /** Where the columns are. Nobody has to measure them again before the nodes change. */
  private columns = new Map<Element, { start: Point; height: number }>()
  /** What was dropped stays on top until it has arrived. */
  private landing?: HTMLElement
  private watched = new Set<Element>()
  private watcher?: ResizeObserver
  private pressed?: { pointer: number; at: Point; target: Element; map: boolean }
  private held?: Held
  /** The click at the end of a drag is not meant for the node. */
  private dragged = false
  private listeners = new Set<() => void>()
  private chosen = ''
  /** When the last movement ends, or 0. */
  private arrival = 0
  /** Nodes are on their way, and not only the map. */
  private traced = false
  /** Ends what makes the map, and a node that is dragged, cheap to move. */
  private loose: (() => void)[] = []
  private loosened?: () => void
  /** Where the room is in the window, while the map moves. To ask with each step would lay out the page. */
  private corner?: Point
  /** The distance between two dots in the picture of the background. */
  private tile = 0
  /** When the percentage has changed for the last time. */
  private counted = 0
  /** The timer that leaves out what nobody sees. */
  private tidying = 0
  /** The timer that ends a movement of the map, or 0 while it stands still. */
  private moves = 0
  private coast = new Coast(({ x, y, zoom }, at) => {
    if (zoom) this.look(zoomAt(this.view, at, Math.exp(zoom)), false, true)
    else this.look(scroll(this.view, this.size, this.extent(), { x, y }), false, true)
    this.carry()
  })
  /** The size of the window. */
  private outer = ''
  /** When the map had something on it for the first time. */
  private opened = 0
  private motion = new Motion()
  private shots: Shots = new Map()
  private sizes = new Map<Element, Size>()
  private ghosts?: HTMLElement
  /** The nodes far outside of the room, which are not drawn. */
  private away = new Away()
  /** For each wire whether it is a new one. */
  private wired = new Map<string, boolean>()
  private trails = new Set<Draw>()
  private early = new Set<() => void>()
  /** What waits until the map stands still, and the timer that ends the waiting. */
  private news = new Set<() => void>()
  private late = 0

  /** Who stands out because somebody points at it. */
  readonly pointing = new Pointing()
  /** What the page gives the map at first, so that it does not have to be laid out twice. */
  readonly first?: { style: object; 'data-narrow'?: string }
  /** All wires with their course, which changes with every step of a drag. */
  readonly links = new Map<string, Link>()
  /** For the page. Each is replaced only when it has changed. The course in it can be an old one. */
  net: Link[] = []
  /** Those that have just gone, while they fade. */
  gone: Link[] = []
  state: State = { percent: 100, moved: false }
  /** The outermost nodes with nothing in view, also not in what they hold. */
  asleep: ReadonlySet<string> = new Set()

  /**
   * `name` is where the arrangement is kept. A map with a `fixed` size has its nodes at set points,
   * and is drawn as large as the window allows.
   */
  constructor(
    private readonly name: string,
    private readonly fixed?: Size,
    private readonly live = false,
    private readonly minWidth = narrowest,
  ) {
    this.places = readPlaces(name)
    this.order = live ? readOrder(name) : []
    const { last } = CanvasBoard
    if (!last || fixed) return
    const wide = this.wide(last)
    this.first = {
      style: { width: wide + 'px', '--fold': this.fold(last) + 'px' },
      'data-narrow': wide < roomy ? '' : undefined,
    }
  }

  follow = (tell: () => void) => {
    this.listeners.add(tell)
    return () => void this.listeners.delete(tell)
  }
  private tell() {
    for (const tell of this.listeners) tell()
  }
  /** For what is drawn along the wires. It is told about each new course, also while nodes move. */
  trail = (draw: Draw) => {
    this.trails.add(draw)
    return () => void this.trails.delete(draw)
  }
  /**
   * For news. It is told at once, or as soon as nothing moves any more. The map is one large picture, and
   * each new word on it would have to be laid out and painted between two steps of a movement.
   */
  whenStill = (tell: () => void) => {
    if (!this.moves && !this.arrival) return void tell()
    this.news.add(tell)
    this.late ||= window.setTimeout(this.catchUp, patience)
    return () => void this.news.delete(tell)
  }
  private catchUp = () => {
    clearTimeout(this.late)
    this.late = 0
    const all = [...this.news]
    this.news.clear()
    for (const tell of all) tell()
  }
  /** For what has to be measured before the nodes get their places. */
  before = (measure: () => void) => {
    this.early.add(measure)
    return () => void this.early.delete(measure)
  }

  attach({ room, dots, sheet, ghosts }: Parts) {
    Object.assign(this, { room, dots, sheet, ghosts })
    // It tells about each element once at first, and by then all of them have been measured.
    this.watcher = new ResizeObserver((all) => {
      if (all.some(this.isNew)) this.layout()
    })
    this.watcher.observe(room)
    const stop = new AbortController(),
      { signal } = stop
    this.pointing.attach(room, signal)
    room.addEventListener('pointerdown', this.press, { signal })
    room.addEventListener('pointermove', this.move, { signal })
    room.addEventListener('pointerup', this.release, { signal })
    room.addEventListener('pointercancel', this.release, { signal })
    room.addEventListener('lostpointercapture', this.release, { signal })
    room.addEventListener('wheel', this.wheel, { signal, passive: false })
    room.addEventListener('keydown', this.key, { signal })
    room.addEventListener('focusin', this.focus, { signal })
    room.addEventListener('dragstart', (e) => e.preventDefault(), { signal })
    room.addEventListener('click', this.click, { signal, capture: true })
    window.addEventListener('keydown', this.escape, { signal, capture: true })
    return () => {
      this.drop(false)
      stop.abort()
      this.watcher!.disconnect()
      this.watched.clear()
      this.pieces = []
      this.ports = []
      this.ends.clear()
      this.motion.end()
      this.coast.stop()
      this.land()
      this.pointing.detach()
      this.catchUp()
      ghosts.replaceChildren()
      this.shots.clear()
      this.away.clear()
      this.wired.clear()
      this.links.clear()
      this.net = []
      this.gone = []
      this.opened = 0
      this.room = this.dots = this.sheet = this.ghosts = undefined
    }
  }

  /** After a node has come or gone. */
  update(chosen: string) {
    const { sheet, watcher, watched } = this
    if (!sheet || !watcher) return
    const now = new Set(sheet.querySelectorAll('[data-port],[data-move]'))
    for (const el of watched) if (!now.has(el)) watcher.unobserve(el)
    for (const el of now) if (!watched.has(el)) watcher.observe(el)
    this.watched = now
    this.layout()
    this.pointing.update(
      this.ports.map((p) => p.el),
      this.net,
      chosen,
    )
    if (chosen && chosen !== this.chosen) this.show(chosen)
    this.chosen = chosen
  }
  /** Whether it has another size than when it was measured. */
  private isNew = ({ target, borderBoxSize: [box] }: ResizeObserverEntry) => {
    if (target === this.room)
      return target.clientWidth !== this.size.width || this.high(this.room) !== this.size.height
    const shot = this.sizes.get(target)
    return (
      !shot || Math.abs(shot.width - box!.inlineSize) >= 1 || Math.abs(shot.height - box!.blockSize) >= 1
    )
  }

  /* Where the map stands */

  zoomBy(by: number, at: Point = { x: this.size.width / 2, y: this.size.height / 2 }, glide = false) {
    if (!this.size.width) return
    this.coast.stop()
    this.atHome = false
    this.look(zoomAt(this.view, at, by), glide, !glide)
  }
  /** As it was when the page opened. */
  home() {
    if (!this.size.width) return
    this.coast.stop()
    this.atHome = true
    this.view = { x: Infinity, y: Infinity, zoom: 1 }
    this.look(this.homeView(), true)
  }
  /** All of the map, even if the text gets small. */
  fit() {
    if (!this.size.width) return
    this.coast.stop()
    const map = this.extent(),
      { all } = fitting(this.size, map, this.best())
    this.atHome = all === this.homeZoom
    this.look(settle({ ...this.view, zoom: all }, this.size, map), true)
  }
  private best({ width, height } = this.size) {
    // Points can be drawn larger than they are. Text in columns has the right size already.
    if (this.fixed)
      return between(0.53, Math.min(width / this.fixed.width, height / this.fixed.height), 2)
    return between(readable, width / this.minWidth, 1)
  }
  /** `calm` after a node has changed: what somebody has just clicked should not move away. */
  private homeView(calm = false) {
    const map = this.extent()
    const best = this.best()
    this.homeZoom = fitting(this.size, map, best, Math.min(best, spread)).width
    const as = calm && this.homeZoom === this.view.zoom ? keep : settle
    return as({ ...this.view, zoom: this.homeZoom }, this.size, map)
  }
  /**
   * `glide` is quick after a click, and slow together with nodes that move. With `goes` this is one of
   * many small steps, and the next one comes with the next picture.
   */
  private look(view: View, glide: boolean | 'slow' = false, goes = false) {
    const { dots, sheet } = this
    // Between two points of the screen, all letters would be blurred.
    if (!goes) view = { ...view, x: Math.round(view.x), y: Math.round(view.y) }
    const old = this.view,
      same = view.x === old.x && view.y === old.y && view.zoom === old.zoom
    this.view = view
    if (this.away.show(Number.isFinite(old.x) ? old : view, view, this.size)) this.doze()
    if (!dots || !sheet) return
    if (goes) this.lift()
    if (glide && !same) {
      sheet.dataset.gliding = glide === 'slow' ? 'slow' : 'quick'
      this.trace(glide === 'slow' ? moving : gliding, false)
    }
    const { x, y, zoom } = view
    sheet.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`
    let dot = 24 * zoom
    while (dot < 16) dot *= 2
    const to = (n: number) => (((n + skirt) % dot) + dot) % dot
    // The dots are one picture that is moved, up to where the next dot has the same place. During a zoom
    // it is also drawn larger than it is. To paint it for each step would sort all layers of the page.
    const large = dot / this.tile
    if (!goes || !(large >= 1 && large <= 1.5)) {
      this.tile = goes ? dot / 1.2 : dot
      dots.style.backgroundSize = `${this.tile}px ${this.tile}px`
    }
    dots.style.transform = `translate(${to(x) - dot}px, ${to(y) - dot}px) scale(${dot / this.tile})`
    const percent = Math.round(zoom * 100)
    if (percent !== this.state.percent && (!goes || performance.now() - this.counted > counting)) {
      this.counted = performance.now()
      this.state = { ...this.state, percent }
      this.tell()
    }
  }
  /**
   * While the map moves it is one finished picture, and the browser only has to put it elsewhere. It is
   * drawn anew when it stands still, because in another size that picture is not sharp.
   */
  private lift() {
    const { sheet, dots, room, moves } = this
    if (!sheet || !dots || !room) return
    if (!moves) {
      sheet.dataset.moving = dots.dataset.moving = ''
      this.loose = [loosen(sheet), loosen(dots)]
      this.pointing.pause(true)
      hush(true)
      const { left, top } = room.getBoundingClientRect()
      this.corner = { x: left, y: top }
    }
    clearTimeout(moves)
    clearTimeout(this.tidying)
    this.tidying = 0
    this.moves = window.setTimeout(() => {
      // Somebody holds it, and can go on at any time.
      if (this.held) return this.lift()
      this.land()
      if (!this.room) return
      this.look(this.view)
      this.rest()
      if (!this.arrival) this.catchUp()
    }, resting)
  }
  /** Nothing moves any more. What can not be seen now does not have to be drawn. */
  private rest() {
    if (!this.fixed) this.tidying ||= window.setTimeout(this.leaveOut, lingering)
  }
  private leaveOut = () => {
    this.tidying = 0
    if (!this.room || this.arrival || this.moves || this.held) return
    if (!this.away.hide(this.view, this.size)) return
    this.doze()
    // Light on a wire that nobody sees rests.
    for (const draw of this.trails) draw()
  }
  /** Finds out what nobody can see, so that the page does not have to keep it up to date. */
  private doze() {
    const up = new Set(this.ports.filter((p) => !this.away.has(p.el)).map((p) => p.row))
    const next = new Set(this.ports.map((p) => p.row).filter((id) => !up.has(id)))
    if (next.size === this.asleep.size && [...next].every((id) => this.asleep.has(id))) return
    this.asleep = next
    this.tell()
  }
  private land() {
    clearTimeout(this.moves)
    if (this.moves) hush(false)
    this.moves = 0
    this.corner = undefined
    for (const end of this.loose.splice(0)) end()
    delete this.sheet?.dataset.moving
    delete this.dots?.dataset.moving
    this.pointing.pause(false)
  }
  /**
   * Waits for so many milliseconds until everything has arrived. The wires follow the `nodes` on their
   * way. When only the map glides they lie still on it.
   */
  private trace(time: number, nodes = true) {
    const { sheet } = this
    if (!sheet) return
    const running = this.arrival > 0
    this.traced ||= nodes
    this.arrival = Math.max(this.arrival, performance.now() + time)
    if (running) return
    const step = () => {
      const here = this.sheet === sheet
      if (here && this.traced) this.ride()
      const late = performance.now() - this.arrival
      if (here && (late < 0 || (late < 500 && this.motion.busy))) requestAnimationFrame(step)
      else {
        this.arrival = 0
        this.traced = false
        delete sheet.dataset.gliding
        if (this.landing && !this.places.has(this.landing.dataset.move!)) this.landing.style.zIndex = ''
        this.landing = undefined
        if (!here) return
        this.ride()
        this.join()
        this.rest()
        if (!this.moves) this.catchUp()
      }
    }
    requestAnimationFrame(step)
  }
  /** Brings a node into view. */
  show(id: string) {
    const el = this.sheet?.querySelector(`[data-port="${CSS.escape(id)}"]`)
    this.coast.stop()
    if (el) this.look(reveal(this.view, this.size, this.boxOf(el)), true)
  }
  /** A node on the map, also while the map is on its way to another size. */
  private boxOf(
    el: Element,
    box = this.sheet!.getBoundingClientRect(),
    by = this.sheet!.offsetWidth / box.width,
  ): Box {
    const r = el.getBoundingClientRect()
    return {
      left: (r.left - box.left) * by,
      top: (r.top - box.top) * by,
      right: (r.right - box.left) * by,
      bottom: (r.bottom - box.top) * by,
    }
  }
  /** The part of the map that has nodes. */
  private extent(): Box {
    if (this.whole) return this.whole
    const all = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    const add = (left: number, top: number, right: number, bottom: number) => {
      all.left = Math.min(all.left, left)
      all.top = Math.min(all.top, top)
      all.right = Math.max(all.right, right)
      all.bottom = Math.max(all.bottom, bottom)
    }
    if (this.fixed) add(0, 0, this.fixed.width, this.fixed.height)
    // A group heading can be a fixed port above the first movable row.
    else
      for (const { el, row } of this.ports) {
        if (row || !el.hasAttribute('data-bounds')) continue
        const { x, y } = this.slotOf(el)
        add(x, y, x + el.offsetWidth, y + el.offsetHeight)
      }
    for (const piece of this.pieces) {
      let { x, y } = piece.slot
      for (let p: Piece | undefined = piece; p; p = p.frame) {
        x += p.off.x + (p.frame?.slot.x ?? 0)
        y += p.off.y + (p.frame?.slot.y ?? 0)
      }
      const { offsetWidth: width, offsetHeight: height } = piece.el
      // Those at a set point have it in their middle.
      if (this.fixed) add(x - width / 2, y - height / 2, x + width / 2, y + height / 2)
      else add(x, y, x + width, y + height)
    }
    return (this.whole = all.left < all.right ? all : { left: 0, top: 0, right: 1, bottom: 1 })
  }
  /** Whether all of a wire can be seen. Light on the others would mostly run where nobody looks. */
  inView({ from, to }: Link) {
    const { x, y, zoom } = this.view,
      { width, height } = this.size
    const seen = (at: number, zero: number, room: number) =>
      zero + at * zoom > 0 && zero + at * zoom < room
    return [from, to].every((p) => seen(p.x, x, width) && seen(p.y, y, height))
  }

  /* Where the nodes are */

  /** After the room or a node has got another size. */
  private layout() {
    const { room, sheet } = this
    if (!room || !sheet) return
    // Nobody knows its room yet. Without its nodes that is found out at once.
    const unknown = !this.size.width && !this.first
    if (unknown) sheet.style.display = 'none'
    const { clientWidth: width } = room,
      height = this.high(room)
    if (unknown) sheet.style.display = ''
    // A page behind another one has no size.
    if (!width || height <= 0) return
    const old = { ...this.size, home: this.homeZoom, fold: this.fold(), sheet: this.wide() }
    const resized = old.width !== width || old.height !== height
    // Returning from Summary mounts a new sheet in the same room. Restore its layout and camera.
    const fresh = !sheet.style.transform
    if (resized || fresh) {
      this.size = { width, height }
      if (!this.fixed) CanvasBoard.last = this.size
      const wide = this.wide()
      sheet.style.width = wide + 'px'
      sheet.toggleAttribute('data-narrow', wide < roomy)
      sheet.style.setProperty('--fold', this.fold() + 'px')
    }
    // A window that is being resized has to follow at once. A line more above the map has not.
    const outer = window.innerWidth + ' ' + window.innerHeight,
      calm = !resized || (old.width === width && this.outer === outer)
    this.outer = outer
    for (const measure of this.early) measure()
    this.ports = this.named(sheet)
    const moves = this.settle(calm, this.live)
    if (this.atHome)
      this.look(this.homeView(calm), (moves || (resized && calm && this.watching())) && 'slow')
    else if (resized) {
      // The same part of the map stays in the middle.
      const { x, y, zoom } = this.view
      this.homeView()
      const next = (zoom * this.homeZoom) / old.home
      const part = (old.width / 2 - x) / zoom / old.sheet,
        down = (old.height / 2 - y) / zoom - old.fold / 2
      this.look({
        zoom: next,
        x: width / 2 - part * sheet.offsetWidth * next,
        y: height / 2 - (down + this.fold() / 2) * next,
      })
    } else if (fresh) this.look(this.view)
    this.draw()
    if (resized && this.chosen) this.show(this.chosen)
    this.away.show(this.view, this.view, this.size)
    this.doze()
    this.rest()
  }
  /** The map goes on below what floats at the lower edge, but its nodes end above it. */
  private high(room: Element) {
    return room.clientHeight - parseFloat(getComputedStyle(room).paddingBottom)
  }
  private wide({ width } = this.size) {
    return this.fixed?.width ?? between(this.minWidth, width, widest)
  }
  /** The height of the first screen. Columns that are lower stand in its middle. */
  private fold(size = this.size) {
    return this.fixed?.height ?? Math.floor(size.height / this.best(size)) - 2 * margin
  }
  private named(sheet: HTMLElement): Port[] {
    return Array.from(sheet.querySelectorAll<HTMLElement>('[data-port]'), (el) => {
      const card = el.closest<HTMLElement>('[data-move]')
      return {
        ...{ id: el.dataset.port!, el, anchor: el.querySelector('[data-anchor]') ?? el },
        // Alone, or one of several in a card. Then its wires end at the edge of the card.
        card: card && card !== el && !('loose' in card.dataset) ? card : null,
        row: outermost(el),
        out: (el.dataset.out ?? '').split(' ').filter(Boolean),
      }
    })
  }
  /**
   * Puts every node in its place, and lets those that change it glide there. Tells whether any do. With
   * `stays` nobody has asked for the change, so what is in view does not go away.
   */
  private settle(glide: boolean, stays = false): boolean {
    const { sheet, ghosts } = this
    if (!sheet || !ghosts) return false
    this.arrange()
    const old = this.shots,
      offs = new Map(this.pieces.map((p) => [p.el, p.off]))
    this.shots = shoot(sheet, (el) => offs.get(el))
    this.sizes = new Map(Array.from(this.shots.values(), (s) => [s.el, s]))
    this.away.measure(this.shots)
    const now = performance.now()
    if (!this.opened && this.shots.size) this.opened = now
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!glide || calm || !this.watching()) {
      this.motion.end()
      return false
    }
    const held = this.held?.what === 'node' ? this.held.piece.el : undefined
    const by = held || !stays ? 0 : this.anchor(old)
    const time = this.motion.play(old, this.shots, ghosts, held, by)
    if (time) this.trace(time)
    return time > 0
  }
  /**
   * A live map changes all the time, also above of what somebody looks at. The rows in view stay where
   * they are then, and the map moves instead. Tells by how much. Where the map begins, something new
   * has to come into view, and not above it.
   */
  private anchor(old: Shots): number {
    const { view, size, sheet } = this
    if (view.y > 0) return 0
    let by = Infinity
    for (const [key, shot] of this.shots) {
      const was = old.get(key)
      if (!was || shot.parent !== undefined || !('loose' in shot.el.dataset)) continue
      const top = view.y + was.at.y * view.zoom
      if (top > size.height || top + was.height * view.zoom < 0) continue
      // When something in view has changed, the rows above it have not moved at all.
      const way = shot.at.y - was.at.y
      if (Math.abs(way) < Math.abs(by)) by = way
    }
    if (!sheet || !Number.isFinite(by) || Math.abs(by) < 0.5) return 0
    delete sheet.dataset.gliding
    this.look({ ...view, y: view.y - by * view.zoom })
    return by
  }
  /** Somebody has seen the map as it was. */
  private watching() {
    return this.opened > 0 && performance.now() - this.opened > settling
  }
  private arrange() {
    this.whole = undefined
    this.columns.clear()
    const byElement = new Map<Element, Piece>(),
      all = Array.from(this.sheet!.querySelectorAll<HTMLElement>('[data-move]'))
    const turned = this.live && this.line(all)
    this.pieces = all.map((el) => {
      const frame = byElement.get(el.parentElement!.closest('[data-move]')!)
      const slot = this.slotOf(el, frame),
        piece = { id: el.dataset.move!, el, frame, slot, off: { x: 0, y: 0 } }
      byElement.set(el, piece)
      return piece
    })
    const free = this.pieces.filter((p) => this.places.has(p.id))
    for (const piece of free) {
      const { x, y } = this.places.get(piece.id)!,
        { width, middle } = this.frameOf(piece)
      piece.off = { x: x * width - piece.slot.x, y: y + middle - piece.slot.y }
    }
    // During a drag this is the piece of the same node, and it stays below the pointer.
    const { held } = this
    if (held?.what === 'node') {
      const piece = (held.piece = byElement.get(held.piece.el) ?? held.piece)
      if (this.live) {
        this.clear(free)
        const { x, y } = this.aim(held)
        piece.off = { x: x - piece.slot.x, y: y - piece.slot.y }
      }
    } else if (this.live) this.clear(free)
    const order = [...this.places.keys()]
    for (const piece of this.pieces) {
      const at = order.indexOf(piece.id)
      this.put(piece, at < 0 ? undefined : at)
    }
    const moved = free.length > 0 || turned
    if (moved !== this.state.moved) {
      this.state = { ...this.state, moved }
      this.tell()
    }
  }
  /**
   * Puts the columns of a live map in order, and takes the free nodes out of them. Tells whether
   * anything has another turn than at first.
   */
  private line(all: HTMLElement[]): boolean {
    let turned = false
    const columns = new Map<HTMLElement, HTMLElement[]>()
    for (const el of all) {
      const column = el.parentElement!
      columns.set(column, [...(columns.get(column) ?? []), el])
    }
    for (const [column, els] of columns) {
      const ids = els.map((el) => el.dataset.move!),
        order = inOrder(ids, this.order),
        other = order.some((id, i) => id !== ids[i])
      turned ||= other
      for (const el of els) {
        const { style, dataset } = el
        style.order = other ? String(order.indexOf(dataset.move!)) : ''
        if (this.places.has(dataset.move!))
          Object.assign(style, {
            ...{ position: 'absolute', left: '0', top: '0' },
            width: column.offsetWidth - (parseFloat(style.marginLeft) || 0) + 'px',
          })
        else if (style.position) Object.assign(style, { position: '', left: '', top: '', width: '' })
      }
    }
    return turned
  }
  /** Where a node is without what moves it. */
  private slotOf(el: HTMLElement, frame?: Piece): Point {
    const slot = { x: 0, y: 0 }
    for (
      let at: HTMLElement | null = el;
      at && at !== this.sheet && at !== frame?.el;
      at = at.offsetParent as HTMLElement | null
    ) {
      slot.x += at.offsetLeft
      slot.y += at.offsetTop
    }
    return slot
  }
  /** Free nodes step aside where something else is. The one that was moved last goes first. */
  private clear(free: Piece[]) {
    const held = this.held?.what === 'node' ? this.held.piece : undefined
    if (!free.some((p) => p !== held)) return
    const isFree = new Set(free)
    // All that can be seen, with the free node that takes it along.
    const cards = Array.from(
      this.sheet!.querySelectorAll<HTMLElement>('[data-port], [data-move]:not([data-loose])'),
    ).flatMap((el) => {
      if (el.matches('[data-move]:not([data-loose]) *')) return []
      let piece = this.pieces.find((p) => p.el === el.closest('[data-move]')),
        free: Piece | undefined,
        carried = false
      const { x, y } = this.slotOf(el),
        at = { x, y }
      for (; piece; piece = piece.frame) {
        carried ||= piece === held
        if (isFree.has(piece)) free ??= piece
        at.x += piece.off.x
        at.y += piece.off.y
      }
      const { offsetWidth: w, offsetHeight: h } = el
      return carried
        ? []
        : [
            {
              free,
              frame: free?.frame,
              box: { left: at.x, top: at.y, right: at.x + w, bottom: at.y + h },
            },
          ]
    })
    const placed = cards.filter((c) => !c.free).map((c) => c.box),
      depth = (p?: Piece): number => (p ? 1 + depth(p.frame) : 0),
      turn = [...this.places.keys()]
    const order = free
      .filter((p) => p !== held)
      .sort((a, b) => depth(a) - depth(b) || turn.indexOf(b.id) - turn.indexOf(a.id))
    for (const piece of order) {
      const own = cards.filter((c) => c.free === piece)
      if (!own.length) continue
      const by = dodge(
        own.map((c) => c.box),
        placed,
        air,
      )
      piece.off = { x: piece.off.x + by.x, y: piece.off.y + by.y }
      for (const card of cards) {
        let within = card.free
        while (within && within !== piece) within = within.frame
        if (!within) continue
        const { left, top, right, bottom } = card.box
        card.box = { left: left + by.x, top: top + by.y, right: right + by.x, bottom: bottom + by.y }
      }
      placed.push(...own.map((c) => c.box))
    }
  }
  /** What the place of a node is measured by. */
  private frameOf({ frame }: Piece) {
    return frame
      ? { width: frame.el.offsetWidth, middle: frame.el.offsetHeight / 2 }
      : { width: this.sheet!.offsetWidth, middle: this.fold() / 2 }
  }
  private put({ el, off }: Piece, order?: number) {
    const by = (n: number) => (this.fixed ? `calc(${n}px - 50%)` : n + 'px')
    // Most nodes are where the page has put them. They stay one picture with what is around them.
    const still = !this.fixed && !off.x && !off.y
    el.style.translate = still ? '' : by(off.x) + ' ' + by(off.y)
    const top = el === this.landing || 'held' in el.dataset
    el.style.zIndex = top ? '99' : order === undefined ? '' : String(order + 2)
  }
  /** Moves a node to a point of its frame, and brings it to the front. */
  private place(piece: Piece, at: Point) {
    const off = { x: at.x - piece.slot.x, y: at.y - piece.slot.y }
    this.whole = undefined
    const home = !this.live && Math.hypot(off.x, off.y) < magnet
    piece.off = home ? { x: 0, y: 0 } : off
    if (!this.live || !this.turn(piece, at)) this.free(piece, home ? undefined : at)
    this.put(piece, home ? undefined : this.places.size)
    // From here it glides on after it was dropped.
    const shot = this.shots.get('move ' + piece.id),
      { slot } = piece
    if (shot) shot.at = { x: slot.x + piece.off.x, y: slot.y + piece.off.y }
  }
  /** Remembers where a free node is, or that it is no longer free. */
  private free(piece: Piece, at?: Point) {
    const places = new Map(this.places)
    places.delete(piece.id)
    if (at) {
      const { width, middle } = this.frameOf(piece)
      places.set(piece.id, { x: at.x / width, y: at.y - middle })
    }
    this.places = places
  }
  private highOf({ el, id }: Piece) {
    return this.shots.get('move ' + id)?.height ?? el.offsetHeight
  }
  private columnOf({ el, frame }: Piece) {
    const column = el.parentElement!,
      known = this.columns.get(column)
    if (known) return known
    const now = { start: this.slotOf(column, frame), height: column.offsetHeight }
    this.columns.set(column, now)
    return now
  }
  /** Gives a node of a live map its turn in the column, or returns false when it is away from it. */
  private turn(piece: Piece, at: Point): boolean {
    const { el, id } = piece,
      column = el.parentElement!,
      { start, height: long } = this.columnOf(piece),
      height = this.highOf(piece),
      free = this.places.has(id)
    const others = this.pieces.filter((p) => p.el.parentElement === column && !this.places.has(p.id)),
      alone = others.every((p) => p === piece)
    const side = free ? beside.in : beside.out,
      end = free ? beyond.in : beyond.out
    if (alone && Math.hypot(at.x - start.x, at.y + height / 2 - start.y - long / 2) > side) return false
    if (Math.abs(at.x - start.x) > side) return false
    if (at.y + height < start.y - end || at.y > start.y + long + end) return false
    const items = others
      .map((p) => ({ p, top: p.slot.y, height: this.highOf(p) }))
      .sort((a, b) => a.top - b.top)
    const from = items.findIndex((i) => i.p === piece),
      to = from < 0 ? turnFor(items, { top: at.y, height }) : turnOf(items, from, at.y)
    this.free(piece)
    if (from !== to) this.setTurn(piece, to)
    return true
  }
  private setTurn({ id, el }: Piece, to: number) {
    const all = Array.from(el.parentElement!.children).flatMap((c) =>
      c instanceof HTMLElement && c.dataset.move !== undefined ? [c.dataset.move] : [],
    )
    // Free ones keep their turn for the day when they come back.
    const ids = inOrder(all, this.order).filter((x) => x !== id),
      line = ids.filter((x) => !this.places.has(x))
    ids.splice(to < line.length ? ids.indexOf(line[to]) : ids.length, 0, id)
    const own = new Set(ids)
    this.order = [...this.order.filter((x) => !own.has(x)), ...ids]
  }
  /** Two nodes that are almost in line look untidy. */
  private straighten(piece: Piece) {
    if (!this.live || !this.places.has(piece.id)) return
    const at = this.atOf(piece),
      { x } = this.slotOf(piece.el.parentElement!, piece.frame)
    if (Math.abs(at.x - x) <= flush) this.free(piece, { x, y: at.y })
  }
  private atOf({ slot, off }: Piece): Point {
    return { x: slot.x + off.x, y: slot.y + off.y }
  }
  private layoutNow(): Layout {
    return { places: this.places, order: this.order }
  }
  private restore({ places, order }: Layout) {
    this.places = places
    this.order = order
  }
  private save() {
    savePlaces(this.name, this.places)
    if (this.live) saveOrder(this.name, this.order)
  }
  private keep(before: Layout) {
    this.history.push(before)
    this.save()
    // The numbers of the others have changed as well, and they make room.
    this.settle(true)
    this.draw()
  }
  /** All nodes back into their columns. */
  tidy() {
    const before = this.layoutNow()
    this.restore({ places: new Map(), order: [] })
    this.keep(before)
    this.home()
    // Ctrl+Z brings the arrangement back.
    this.room?.focus({ preventScroll: true })
  }
  private undo() {
    const before = this.history.pop()
    if (!before) return
    this.restore(before)
    this.save()
    this.settle(true)
    this.draw()
  }

  /* The wires */

  /** Measures where the wires end, and draws them. */
  private draw() {
    const { sheet } = this
    if (!sheet || !this.size.width) return
    const whole = sheet.getBoundingClientRect(),
      by = this.wide() / whole.width,
      cards = new Map<Element, Box>(),
      /** How many nodes with several wires each column has so far. */
      columns = new Map<number, number>()
    const edges = (card: HTMLElement) => {
      const box = cards.get(card) ?? this.boxOf(card, whole, by)
      cards.set(card, box)
      return { left: box.left, right: box.right }
    }
    this.ends = new Map(
      this.ports.map(({ id, el, anchor, card, out }) => {
        const own = this.boxOf(anchor, whole, by),
          box = card ? { ...own, ...edges(card) } : own,
          ways = this.motion.ways(anchor, sheet),
          { x, y } = offOf(ways),
          rest = shifted(box, { x: -x, y: -y }),
          column = Math.round(rest.right),
          // Those with one wire lead to the same node, so they share its line.
          many = out.length > 1,
          nth = many ? (columns.get(column) ?? 0) : 0
        if (many) columns.set(column, nth + 1)
        return [id, { el, box, rest, ways, row: !!card, out, nth }]
      }),
    )
    this.join()
  }
  /** The wires go along with the nodes that are on their way. */
  private ride() {
    const ids = new Set<string>()
    for (const [id, end] of this.ends) {
      if (!end.ways.length) continue
      const box = shifted(end.rest, offOf(end.ways))
      if (box.left === end.box.left && box.top === end.box.top) continue
      end.box = box
      ids.add(id)
    }
    if (ids.size) this.rejoin(ids)
  }
  /** The wires of a node that was moved. To measure all others again would be slow in a drag. */
  private shift({ el }: Piece, { x, y }: Point) {
    const ids = new Set<string>()
    for (const [id, end] of this.ends) {
      if (!el.contains(end.el)) continue
      end.box = shifted(end.box, { x, y })
      end.rest = shifted(end.rest, { x, y })
      ids.add(id)
    }
    this.rejoin(ids)
  }
  /** Only the wires of these nodes have another course, and only those that can be seen are drawn. */
  private rejoin(ids: ReadonlySet<string>) {
    const { ends, links } = this,
      changed = new Set<string>()
    for (const [key, link] of links) {
      if (!ids.has(link.source) && !ids.has(link.target)) continue
      const a = ends.get(link.source),
        b = ends.get(link.target)
      if (!a || !b || !this.crosses(a.box, b.box)) continue
      const curve = route(a.box, b.box, a.row, b.row, a.nth),
        d = pathOf(curve)
      if (d === link.d) continue
      links.set(key, { ...link, ...curve, d })
      changed.add(key)
    }
    if (changed.size) for (const draw of this.trails) draw(changed)
  }
  /** Whether a wire between the two can be seen. In the middle of a long one neither of them is. */
  private crosses(a: Box, b: Box) {
    const { x, y, zoom } = this.view,
      { width, height } = this.size
    const over = (from: number, to: number, zero: number, room: number) =>
      zero + to * zoom > 0 && zero + from * zoom < room
    return (
      over(Math.min(a.left, b.left), Math.max(a.right, b.right), x, width) &&
      over(Math.min(a.top, b.top), Math.max(a.bottom, b.bottom), y, height)
    )
  }
  private join() {
    const { ends, wired } = this
    const links: Link[] = []
    for (const [source, { box, row, out, nth }] of ends)
      for (const name of out) {
        const planned = name.endsWith('~'),
          target = planned ? name.slice(0, -1) : name,
          to = ends.get(target)
        if (!to) continue
        const curve = route(box, to.box, row, to.row, nth),
          key = keyOf({ source, target })
        if (!wired.has(key)) wired.set(key, this.watching())
        links.push({ ...curve, source, target, planned, fresh: wired.get(key)!, d: pathOf(curve) })
      }
    const { net } = this,
      joined = (l: Link, i: number) =>
        net[i]!.source === l.source && net[i]!.target === l.target && net[i]!.planned === l.planned
    const same = net.length === links.length && links.every(joined)
    if (same && links.every((l) => this.links.get(keyOf(l))?.d === l.d)) return
    if (!same) this.fade(links)
    this.links.clear()
    for (const link of links) this.links.set(keyOf(link), link)
    if (!same) {
      this.net = links
      this.tell()
    }
    for (const draw of this.trails) draw()
  }

  /** Wires that are no longer there go slowly. */
  private fade(links: Link[]) {
    const now = new Set(links.map(keyOf))
    const gone = [...this.links.values()].filter((l) => !now.has(keyOf(l)))
    for (const l of gone) this.wired.delete(keyOf(l))
    if (!gone.length || !this.watching()) return
    this.gone = [...this.gone, ...gone]
    window.setTimeout(() => {
      this.gone = this.gone.filter((l) => !gone.includes(l))
      this.tell()
    }, fading)
  }

  /* The mouse, a finger or a pen */

  private inRoom({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    let { corner } = this
    if (!corner) {
      const { left, top } = this.room!.getBoundingClientRect()
      corner = { x: left, y: top }
    }
    return { x: clientX - corner.x, y: clientY - corner.y }
  }
  private onMap({ x, y }: Point): Point {
    return { x: (x - this.view.x) / this.view.zoom, y: (y - this.view.y) / this.view.zoom }
  }
  private press = (e: PointerEvent) => {
    this.dragged = false
    if (this.held || !e.isPrimary || (e.button !== 0 && e.button !== 1)) return
    const target = e.target as Element
    if (e.button === 0 && target.closest('input, textarea, select, a')) return
    this.pressed = {
      pointer: e.pointerId,
      at: this.inRoom(e),
      target,
      map: e.button === 1,
    }
    // The picture of the map is ready by the time that somebody moves it.
    if (!target.closest('[data-port]')) this.lift()
  }
  private move = (e: PointerEvent) => {
    const { pressed } = this,
      at = this.inRoom(e)
    if (pressed?.pointer === e.pointerId) {
      if (!e.buttons) return void (this.pressed = undefined)
      if (Math.hypot(at.x - pressed.at.x, at.y - pressed.at.y) < slack) return
      this.pressed = undefined
      this.take(pressed)
    }
    const { held } = this
    if (held?.pointer !== e.pointerId) return
    if (held.what === 'map') {
      const by = { x: at.x - held.last.x, y: at.y - held.last.y }
      held.last = at
      this.look(drag(this.view, this.size, this.extent(), by), false, true)
    } else {
      held.last = at
      this.carry()
    }
  }
  /** Starts to drag what was pressed: a node, or else the map. */
  private take({ pointer, at, target, map }: NonNullable<CanvasBoard['pressed']>) {
    const room = this.room!
    const el = target.closest<HTMLElement>('[data-move]')
    // What only holds other nodes together is as good as empty.
    const empty = !!el && 'loose' in el.dataset && !target.closest('[data-port]')
    const piece = !map && !empty && this.pieces.find((p) => p.el === el)
    this.dragged = true
    this.coast.stop()
    delete this.sheet!.dataset.gliding
    if (piece) {
      const own = this.atOf(piece),
        base = this.baseOf(piece)
      this.held = {
        what: 'node',
        pointer,
        piece,
        from: this.onMap(at),
        at: { x: own.x + base.x, y: own.y + base.y },
        last: at,
        before: this.layoutNow(),
      }
      piece.el.dataset.held = 'true'
      this.away.free(piece.el)
      this.motion.stop(piece.el)
      this.loosened = loosen(piece.el, 'translate')
      // The map stays where it is from now on, also when a node gets larger.
      this.atHome = false
      requestAnimationFrame(this.pull)
    } else {
      this.held = { what: 'map', pointer, last: at }
      this.atHome = false
    }
    room.dataset.dragging = this.held.what
    ;(piece ? piece.el : room).setPointerCapture(pointer)
  }
  /** The node stays below the pointer. */
  private carry() {
    const { held } = this
    if (held?.what !== 'node') return
    // It has ended and is gone while somebody was dragging it.
    if (!held.piece.el.isConnected) return this.drop(false)
    const { places, order } = this,
      { piece } = held,
      old = piece.off
    this.place(piece, this.aim(held))
    // The others make room, or close up.
    const others =
      this.live && (places.has(piece.id) !== this.places.has(piece.id) || order !== this.order)
    if (others) this.settle(true)
    if (others) this.draw()
    else this.shift(piece, { x: piece.off.x - old.x, y: piece.off.y - old.y })
  }
  /** Where the node that is dragged has to be now. */
  private aim({ piece, last, at, from }: Extract<Held, { what: 'node' }>): Point {
    const now = this.onMap(last),
      base = this.baseOf(piece)
    return { x: at.x + now.x - from.x - base.x, y: at.y + now.y - from.y - base.y }
  }
  /** Where the node around a node is on the map. It can move while something in it is dragged. */
  private baseOf({ frame }: Piece): Point {
    if (!frame) return { x: 0, y: 0 }
    const { x, y } = this.atOf(frame),
      base = this.baseOf(frame)
    return { x: x + base.x, y: y + base.y }
  }
  /** At the edge of the room the map moves on, so a node can be dragged further than that. */
  private pull = () => {
    const { held, size } = this
    if (held?.what !== 'node') return
    const speed = (at: number, room: number) =>
      at < rim
        ? Math.min(14, (rim - at) / 2)
        : at > room - rim
          ? -Math.min(14, (at - room + rim) / 2)
          : 0
    const by = { x: speed(held.last.x, size.width), y: speed(held.last.y, size.height) }
    if (by.x || by.y) {
      this.look({ ...this.view, x: this.view.x + by.x, y: this.view.y + by.y }, false, true)
      this.carry()
    }
    requestAnimationFrame(this.pull)
  }
  private release = (e: PointerEvent) => {
    if (this.pressed?.pointer === e.pointerId) this.pressed = undefined
    if (this.held?.pointer === e.pointerId) this.drop(true)
  }
  private drop(stay: boolean) {
    const { held, room } = this
    if (!held) return
    this.held = undefined
    this.loosened?.()
    this.loosened = undefined
    delete room!.dataset.dragging
    if (held.what === 'map') return
    delete held.piece.el.dataset.held
    if (this.live) this.landing = held.piece.el
    if (stay && held.piece.el.isConnected) {
      this.straighten(held.piece)
      return this.keep(held.before)
    }
    this.restore(held.before)
    this.settle(true)
    this.draw()
  }
  private click = (e: MouseEvent) => {
    // One that comes from the keyboard has no count.
    if (!this.dragged || !e.detail) return
    e.stopPropagation()
    e.preventDefault()
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    if (!this.size.width) return
    const lines = e.deltaMode ? 20 : 1,
      at = this.inRoom(e)
    const by = { x: e.deltaX * lines, y: e.deltaY * lines }
    // Two fingers that are spread on a touchpad arrive as a wheel with Ctrl, in small steps.
    const zooms = e.ctrlKey || e.metaKey,
      small = Math.max(Math.abs(by.x), Math.abs(by.y)) < notch
    if (zooms) this.atHome = false
    else if (e.shiftKey && !by.x) [by.x, by.y] = [by.y, 0]
    const zoom = -by.y * (small ? 0.01 : 0.002)
    if (!small && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      return this.coast.push(zooms ? { zoom } : by, at)
    if (zooms) this.look(zoomAt(this.view, at, Math.exp(zoom)), false, true)
    else this.look(scroll(this.view, this.size, this.extent(), by), false, true)
    this.carry()
  }

  /* The keyboard */

  private key = (e: KeyboardEvent) => {
    const target = e.target as Element
    if (target.closest('input:not([type="checkbox"]), textarea, select') || e.altKey) return
    const { key } = e
    if (e.ctrlKey || e.metaKey) {
      if (key.toLowerCase() !== 'z' || e.shiftKey || !this.history.length) return
      e.preventDefault()
      return this.undo()
    }
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]
    if (arrow) {
      e.preventDefault()
      const [x, y] = arrow
      this.coast.stop()
      const el = e.shiftKey && target.closest('[data-move]')
      const piece = el && this.pieces.find((p) => p.el === el)
      if (!piece) {
        const by = { x: x * stride.map, y: y * stride.map }
        return this.look(scroll(this.view, this.size, this.extent(), by))
      }
      const before = this.layoutNow()
      this.atHome = false
      this.step(piece, x, y)
      this.keep(before)
      this.look(reveal(this.view, this.size, this.boxOf(piece.el)))
    } else if (key === '+' || key === '=') this.zoomBy(1.2, undefined, true)
    else if (key === '-') this.zoomBy(1 / 1.2, undefined, true)
    else if (key === '0') this.home()
  }
  /** Moves a node with the keyboard. In a column of a live map it changes its turn, or leaves. */
  private step(piece: Piece, x: number, y: number) {
    const at = this.atOf(piece)
    let by = stride.node
    if (this.live && !this.places.has(piece.id)) {
      const line = this.pieces
        .filter((p) => p.el.parentElement === piece.el.parentElement && !this.places.has(p.id))
        .sort((a, b) => a.slot.y - b.slot.y)
      const to = line.indexOf(piece) + y
      if (y) return void (line[to] && this.setTurn(piece, to))
      by = beside.out + stride.node
    }
    this.place(piece, { x: at.x + x * by, y: at.y + y * by })
  }
  /** Leaves a drag, and nothing else. */
  private escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || this.held?.what !== 'node') return
    // An open panel listens at the same place.
    e.stopImmediatePropagation()
    this.drop(false)
  }
  /** Somebody who goes from node to node with the keyboard has to see where they are. */
  private focus = (e: FocusEvent) => {
    const el = e.target as Element
    if (el !== this.room && el.matches(':focus-visible'))
      this.look(reveal(this.view, this.size, this.boxOf(el)))
  }
}
