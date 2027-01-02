import { breath, slice } from '../../lib/breath'
import { onTheme } from '../../theme/store'
import { between, drag, zoomAt, type Box, type Point, type Size, type View } from '../canvas/camera'
import { readPlaces, savePlaces, type Places } from '../canvas/places'
import { readLook } from './look'
import { legible, type Area, type Name } from './names'
import { steps } from './kin'
import { besides, hubFont, levels, Painter, scaleOf, sizeAt, type Label } from './paint'
import { orbits } from './orbits'
import { Physics, type Spot, type Wire } from './physics'
import { Replay, type Story } from './replay'

export type Dot = {
  id: string
  name: string
  /** The hubs on which it hangs, by their number. */
  on: readonly number[]
  /** Its colors, like #1b1e20. With several, each has a part of the dot. */
  colors: readonly string[]
  /** A new one has a soft light around it. */
  fresh?: boolean
  /** From 0 to 1, how much it counts. It is as large as that. Without it, its lines decide. */
  worth?: number
  /** Its circle, by the number of it. */
  circle?: number
}
/** What dots have in common. Its picture and its name are elements of the page, see Graph.tsx. */
export type Hub = {
  id: string
  name: string
  /** What stands behind its name. */
  count?: string
  /** It is in the middle, and the other hubs hang on it. */
  root?: boolean
  color: string
}
/** The color of a line. One that leads to another hub changes it on the way. */
export type Ink = string | readonly [string, string]
/** What a map shows. It has to be the same object as long as nothing has changed. */
export type Picture = {
  /** The arrangement. Where somebody has put things is kept for each one. */
  key: string
  hubs: readonly Hub[]
  dots: readonly Dot[]
  /** Dots that are connected, by their numbers. */
  wires: readonly Wire[]
  /** The color of each of these lines. */
  inks: readonly Ink[]
  /** From 0 to 1, how much each line holds. A strong one is short and thick. */
  holds?: readonly number[]
  /**
   * The colors of the circles. With them, the dots are around the hub in the middle by what they are
   * worth, each circle on a side of its own, and no lines lead to the hub.
   */
  circles?: readonly string[]
}
/** How a map lies in its part of the page. */
export type Frame = {
  /** So much room at its edges belongs to what lies above it: top, right, bottom and left. */
  pad: readonly [number, number, number, number]
}

/** From the middle of a hub to its edge. */
const sizes = { root: 24, other: 19 }
/** The name of a hub: how high it is, how far below the hub, and the room beside it. */
const below = { height: 17, gap: 5, side: 7 }
/** So much room is around the outer dots, so that their names fit beside them or below them. */
const rim = { x: 76, y: 30 }
/** In a small window it is at most this part of it. */
const rimPart = 0.08
/** A map with few dots is not drawn larger than this, and one with many not smaller. */
const largest = 2,
  smallest = 0.1
/** With less than this, the names of the hubs do not push the dots any further apart. */
const readable = 0.55
/** A press that moves less than this is a click. */
const slack = 4
/** This near to a dot, the pointer means it. */
const reach = 9
/** One press of an arrow key moves a dot this far. */
const stride = 14
/** Let go of at more than this speed, a dot was thrown and not put down. Pixels in a second. */
const thrown = 650
/**
 * The best connected ones say what the map is about. Their names are larger and come first: so many
 * of them, but only one of so many dots, and only with so many lines.
 */
const known = { first: { most: 6, of: 16 }, next: { most: 22, of: 6 }, lines: 4 }
/** Names look for a new place this often while the dots move, and the map follows them. */
const looking = 170
/**
 * How clear the dots are around the one that stands out: that one itself, those that it is connected
 * with, the friends of these, their friends, and all others. The first row is for the pointer.
 */
const fades = {
  near: [1, 1, 0.6, 0.36, 0.18],
  open: [1, 1, 0.76, 0.58, 0.42],
}
/** A new dot has arrived after this many milliseconds. A ring then goes out from it. */
const landing = 620,
  ringing = 1100
/** When the use of the dots has changed, all of them go to their new places in so many seconds. */
const gliding = 0.9
/** A place is kept as a part of this, like on the other maps. */
const unit = 1000

type Held =
  | { what: 'map'; pointer: number; last: Point; way: Track }
  | { what: 'dot'; pointer: number; i: number; off: Spot; last: Point; before: Places; way: Track }

/** Where all dots are, by their numbers. */
type Spots = { readonly x: Float64Array; readonly y: Float64Array }

/** Does long work in parts, so the page can answer in between. It ends early if it is no longer `wanted`. */
async function inParts(way: Generator<void>, wanted: () => boolean) {
  let until = performance.now() + slice
  while (!way.next().done) {
    if (performance.now() < until) continue
    await breath()
    if (!wanted()) return false
    until = performance.now() + slice
  }
  return true
}

/** Where the pointer was in the last moments, for the speed at which something is let go. */
class Track {
  private readonly at: (Point & { time: number })[] = []
  add({ x, y }: Point) {
    this.at.push({ x, y, time: performance.now() })
    if (this.at.length > 12) this.at.shift()
  }
  speed(): Point {
    const now = performance.now(),
      late = this.at.filter((p) => now - p.time < 90)
    const first = late[0],
      last = late.at(-1)
    if (!first || !last || last.time - first.time < 12) return { x: 0, y: 0 }
    const by = 1000 / (now - first.time)
    return { x: (last.x - first.x) * by, y: (last.y - first.y) * by }
  }
}

/**
 * A map of dots that behave like real things: they push each other away, lines pull them together,
 * and one that is dragged takes the others along. Put down, it stays there. Thrown, it flies on and
 * comes back to those it is connected with.
 *
 * It has the buttons and keys of the other maps, see `CanvasBoard`. But hundreds of dots move at
 * once here, so all of it is one picture instead of a node for each. Nothing is drawn while nothing
 * moves.
 */
export class GraphBoard {
  /** What the buttons show. Replaced only when it has changed, like all that the page reads. */
  state = { percent: 100, moved: false }
  /** The dot below the pointer, and the one that somebody has reached with the keyboard. */
  pointed = ''
  focused = ''
  /** The pointer is on the row of the dot and not on the map. */
  away = false
  open: (id: string) => void = () => {}

  private room?: HTMLElement
  /** Has an element for each hub, in the same order. */
  private layer?: HTMLElement
  private painter?: Painter
  private frame: Frame = { pad: [0, 0, 0, 0] }
  private size: Size = { width: 0, height: 0 }
  /** Where the map is on the page. Shown elsewhere, it starts from there. */
  private seat?: Point
  private view: View = { x: 0, y: 0, zoom: 1 }
  /** Where the map is on its way to, and how fast it still slides after somebody has pushed it. */
  private goal?: View
  private slide: Point = { x: 0, y: 0 }
  /** What counts is in view. It stays like that until somebody moves the map. */
  private atHome = true
  private box: Box = { left: 0, top: 0, right: 0, bottom: 0 }

  private picture: Picture = { key: '', hubs: [], dots: [], wires: [], inks: [] }
  /** What comes next, while the map is hidden. */
  private later?: Picture
  /** What comes next, while the first picture still opens or the dots are on their way. */
  private waits?: Picture
  /** The hubs and then the dots. All lists below have one entry for each of them. */
  private ids: string[] = []
  private hubs = 0
  private wires: readonly Wire[] = []
  private index = new Map<string, number>()
  private physics = new Physics(0, [])
  private labels: Label[] = []
  /** The names of the hubs in pixels. */
  private rooms: Size[] = []
  /** Which dots the filters leave. */
  private wanted?: (id: string) => boolean
  private matching = new Uint8Array()
  private chosen = ''
  /** What can be seen of each dot at this moment, on its way to how it should be. */
  private shade = new Float32Array()
  private grown = new Float32Array()
  private named = new Float32Array()
  private side = new Int8Array()
  private free = new Uint8Array()
  private gone: { x: number; y: number; radius: number; colors: readonly string[]; left: number }[] = []
  /** How many lines the others are away from the dot that stands out. */
  private circle?: { of: number; in: Physics; far: ReadonlyMap<number, number> }
  /** The first picture is being worked out, and nothing can be seen of it. */
  private making = false
  /** While the picture grows: when each dot comes, and where it will be. */
  private growth?: { from: number; born: Float64Array; x: Float64Array; y: Float64Array }
  /** Finds the next places of all dots, while the map itself still shows the last ones. */
  private ahead?: Physics
  /** While all dots go to other places: where they were, and where they will be. */
  private glide?: { from: number; was: readonly Spot[]; x: Float64Array; y: Float64Array }
  /** New ones that come from somewhere on the page, and rings around those that have arrived. */
  private coming = new Map<string, Point>()
  private rings: { id: string; at: number }[] = []
  /** What has happened to the dots, while somebody looks at it. */
  replay?: Replay
  /** The part of it that the page knows. */
  private told = -1

  private places: Places = new Map()
  private history: Places[] = []
  private pressed?: { pointer: number; at: Point; i: number; map: boolean }
  private held?: Held
  private running = false
  private last = 0
  private looked = 0
  private measured = 0
  private listeners = new Set<() => void>()

  follow = (tell: () => void) => {
    this.listeners.add(tell)
    return () => void this.listeners.delete(tell)
  }
  private tell() {
    for (const tell of this.listeners) tell()
  }

  attach(room: HTMLElement, canvas: HTMLCanvasElement, layer: HTMLElement, frame: Frame) {
    const look = () => readLook(room)
    this.room = room
    this.layer = layer
    this.frame = frame
    // Another part of the page shows it from here on.
    this.atHome = true
    this.painter = new Painter(canvas, look())
    const stop = new AbortController(),
      { signal } = stop,
      watcher = new ResizeObserver(() => this.layout())
    watcher.observe(room)
    room.addEventListener('pointerdown', this.press, { signal })
    room.addEventListener('pointermove', this.move, { signal })
    room.addEventListener('pointerup', this.release, { signal })
    room.addEventListener('pointercancel', this.release, { signal })
    room.addEventListener('lostpointercapture', this.release, { signal })
    room.addEventListener('pointerleave', () => this.point(-1), { signal })
    room.addEventListener('wheel', this.wheel, { signal, passive: false })
    room.addEventListener('keydown', this.key, { signal })
    room.addEventListener('blur', () => this.focus(-1), { signal })
    window.addEventListener('keydown', this.escape, { signal, capture: true })
    const theme = onTheme(() => {
      this.painter?.wear(look())
      this.relabel()
      this.wake()
    })
    // The first words may come before the letters for them.
    if (document.fonts.status !== 'loaded')
      void document.fonts.ready.then(() => {
        if (signal.aborted) return
        this.painter?.wear(look())
        this.relabel()
        this.wake()
      })
    const { left, top } = room.getBoundingClientRect(),
      { seat } = this
    if (seat) this.view = { ...this.view, x: this.view.x + seat.x - left, y: this.view.y + seat.y - top }
    this.relabel()
    this.layout(true)
    return () => {
      this.drop(false)
      const { left, top } = room.getBoundingClientRect()
      // It is only known while the map can be seen.
      if (this.size.width) this.seat = { x: left, y: top }
      stop.abort()
      theme()
      watcher.disconnect()
      this.room = this.painter = this.layer = undefined
    }
  }

  /** The map lies in its part of the page in another way, because something above it has moved. */
  lay(frame: Frame) {
    if (frame === this.frame) return
    this.frame = frame
    if (this.atHome) this.go(this.whole())
  }

  /** How far a dot is away from the lower left corner of the map. */
  fromCorner(id: string): Point | undefined {
    const i = this.index.get(id)
    if (i === undefined) return
    const { x, y } = this.onScreen(i)
    return { x, y: this.size.height - y }
  }
  /** With how many others a dot is connected. */
  linesOf(id: string) {
    return this.physics.degree[this.index.get(id) ?? -1] ?? 0
  }

  /* What is on the map */

  /** Shows this. Dots that were there before go to their new place from where they are. */
  show(picture: Picture) {
    if (!this.room || picture === this.picture) return
    // Nothing is worked out for a map that nobody sees.
    this.later = this.size.width ? undefined : picture
    if (this.later) return
    const { key, hubs, dots } = picture,
      old = {
        ...{ picture: this.picture, ids: this.ids, index: this.index, hubs: this.hubs },
        physics: this.physics,
      }
    const n = hubs.length,
      other = key !== old.picture.key
    const same =
      !other &&
      String(picture.wires) === String(old.picture.wires) &&
      String(picture.holds) === String(old.picture.holds) &&
      String(ofAll(picture)) === String(ofAll(old.picture))
    // In the middle of its opening, another picture would throw everything about, and while somebody has
    // a dot in the hand it would take that away.
    const busy = this.making || this.growth || this.ahead || this.glide || this.held?.what === 'dot',
      alike = String(hubs.map((h) => h.id)) === String(old.picture.hubs.map((h) => h.id))
    this.waits = busy && !other && !same && alike ? picture : undefined
    if (this.waits) return
    this.picture = picture
    if (other) {
      this.places = readPlaces(key)
      this.history = []
    }
    if (!same) {
      const ids = [...hubs, ...dots].map((d) => d.id),
        wires = picture.wires.map(([a, b]): Wire => [a + n, b + n]),
        was = (i: number) => old.index.get(ids[i]!)
      Object.assign(this, { ids, wires, hubs: n, index: new Map(ids.map((id, i) => [id, i])) })
      const { holds, circles } = picture,
        worth = dots.map((d) => d.worth ?? 0)
      this.physics = new Physics(
        ids.length,
        wires,
        this.wide(),
        (i) => this.before(i, old),
        {
          sizes: hubs.map((h) => (h.root ? sizes.root : sizes.other)),
          root: hubs.findIndex((h) => h.root),
          on: (i) => dots[i - n]!.on,
        },
        {
          worth: (i) => dots[i - n]!.worth,
          holds,
          seats:
            circles &&
            orbits(
              worth,
              dots.map((d) => d.circle),
              picture.wires,
              holds ?? picture.wires.map(() => 0.5),
            ),
        },
      )
      // A new one begins with nothing: it cannot be seen yet, and has no size and no name.
      const kept = (list: Float32Array | Int8Array) => ids.map((_, i) => list[was(i) ?? -1] ?? 0)
      this.shade = Float32Array.from(kept(this.shade))
      this.grown = Float32Array.from(kept(this.grown))
      this.named = Float32Array.from(kept(this.named))
      // One that counts more or less than before gets its new size little by little.
      this.grown.forEach((size, i) => {
        const before = old.physics.radius[was(i) ?? -1]
        if (i >= n && before) this.grown[i] = (size * before) / this.physics.radius[i]!
      })
      this.side = Int8Array.from(kept(this.side))
      old.picture.dots.forEach((d, at) => {
        if (this.index.has(d.id)) return
        const { x, y, radius } = old.physics,
          i = at + old.hubs
        this.gone.push({ x: x[i]!, y: y[i]!, radius: radius[i]!, colors: d.colors, left: 1 })
      })
      for (const id of this.coming.keys()) {
        const i = this.index.get(id)
        if (i === undefined) continue
        this.shade[i] = this.grown[i] = 1
        this.rings.push({ id, at: performance.now() + (calm() ? 0 : landing) })
        this.coming.delete(id)
      }
      this.free = Uint8Array.from(ids, (_, i) => this.free[was(i) ?? -1] ?? 0)
      this.growth = this.ahead = this.glide = undefined
      this.held = undefined
      this.making = false
      if (this.replay) {
        const { part, runs, story } = this.replay
        this.play(story, part, runs)
      }
    }
    this.filter(this.wanted)
    this.relabel()
    this.nail()
    if (!same) {
      if (!old.ids.length) void this.begin()
      else if (calm()) this.rest()
      // Each place follows from all others there, so the dots only have to go to where they end up.
      else if (picture.circles && !other) void this.regroup()
      // Everything looks for another place, which takes a little longer than a new dot.
      else this.physics.wake(other)
    }
    this.wake()
  }
  /** Where a dot of the next picture is now. */
  private before(i: number, old: { index: Map<string, number>; physics: Physics }) {
    const { ids, hubs, picture } = this,
      { x, y, vx, vy } = old.physics
    const n = old.index.get(ids[i]!)
    if (n !== undefined) return { x: x[n]!, y: y[n]!, vx: vx[n]!, vy: vy[n]! }
    const from = this.coming.get(ids[i]!)
    if (from) {
      const { left, top, width, height } = this.room!.getBoundingClientRect()
      return this.onMap({
        x: between(-30, from.x - left, width + 30),
        y: between(-30, from.y - top, height + 30),
      })
    }
    if (i >= hubs) return
    // A new hub starts in the middle of those that hang on it.
    const own = picture.dots.flatMap((d) => (d.on.includes(i) ? (old.index.get(d.id) ?? []) : []))
    if (!own.length) return
    const middle = (list: Float64Array) => own.reduce((sum, n) => sum + list[n]!, 0) / own.length
    return { x: middle(x), y: middle(y) }
  }
  /** Goes to the end of all movement. */
  private rest() {
    const way = this.resting()
    while (!way.next().done);
  }
  private *resting() {
    yield* this.placing(this.physics)
    this.box = this.extent()
    this.go(this.whole(), false)
  }
  private *placing(physics: Physics) {
    // How much of the map the names need is only known when its size is.
    for (let n = 0; n < 2; n++) {
      yield* physics.settling()
      this.makeRoom(physics)
    }
    yield* physics.settling()
  }
  /** Finds the first picture. With hundreds of dots this takes a third of a second, so it is cut up. */
  private async begin() {
    if (calm()) {
      this.rest()
      this.shade.fill(1)
      this.grown.fill(1)
      return
    }
    const { physics } = this
    this.making = true
    const done = await inParts(this.resting(), () => {
      // The names of the hubs are elements of the page, and are not to be seen yet either.
      this.faces()
      // Another picture can come meanwhile.
      return this.physics === physics
    })
    if (!done) return
    this.making = false
    this.sprout()
    this.wake()
  }
  /**
   * Everything goes straight to its new place, and nothing swings on the way. The map can be used
   * while these places are looked for. As soon as somebody moves something, the forces decide.
   */
  private async regroup() {
    const { physics } = this,
      ahead = physics.twin()
    physics.stop()
    this.ahead = ahead
    const done = await inParts(this.placing(ahead), () => this.ahead === ahead && !physics.awake)
    if (this.ahead !== ahead) return
    this.ahead = undefined
    if (!done) return this.wake()
    const was = Array.from(physics.x, (x, i) => ({ x, y: physics.y[i]! }))
    physics.names = ahead.names
    this.glide = { from: 0, was, x: ahead.x, y: ahead.y }
    this.box = this.extent()
    if (this.atHome) this.go(this.whole())
    else this.reveal(this.index.get(this.chosen) ?? -1)
    this.wake()
  }
  /** The first picture grows along its lines. Each dot comes out of the one that it belongs to. */
  private sprout() {
    const { physics } = this,
      { count, parent, depth } = physics
    const far = Math.max(1, this.box.right - this.box.left)
    const born = Float64Array.from(physics.x, (x, i) =>
      parent[i]! < 0
        ? // Those without lines light up from the middle to the edge.
          0.2 + (0.9 * Math.hypot(x, physics.y[i]!)) / far
        : 0.13 * depth[i]! + ((i * 0.618) % 1) * 0.16,
    )
    // It starts with the hub in the middle, or with the best connected dot.
    if (count) born[Math.max(0, parent.indexOf(-1))] = 0
    this.growth = { from: 0, born, x: physics.x.slice(), y: physics.y.slice() }
  }
  /** A dot with this ID flies in from a place on the page. One that is there already gets a ring. */
  expect(id: string, from: Point) {
    if (!this.room) return
    if (!this.index.has(id)) return void this.coming.set(id, from)
    this.rings.push({ id, at: performance.now() })
    this.wake()
  }
  /** Shows what has happened to the dots, from `part` on. Without a story the map is as it is now. */
  play(story?: Story, part = 0, runs = true) {
    this.replay = story && new Replay(story, this.index, this.ids.length, calm())
    if (this.replay) {
      if (part) this.replay.seek(part)
      this.replay.runs = runs
    }
    this.told = -1
    this.tell()
    this.wake()
  }
  /** Goes to a moment of it, or stops and goes on. */
  seek(part: number) {
    this.replay?.seek(part)
    this.tell()
    this.wake()
  }
  pause(runs: boolean) {
    const { replay } = this
    if (!replay) return
    // At the end it starts again.
    if (runs && replay.part === 1) replay.seek(0)
    replay.runs = runs
    this.tell()
    this.wake()
  }
  /** Which dots the filters leave. The others fade, and the map goes to those that stay. */
  filter(wanted?: (id: string) => boolean) {
    const { ids, hubs, picture, matching } = this
    this.wanted = wanted
    const next = Uint8Array.from(ids, (id, i) => (i < hubs || !wanted || wanted(id) ? 1 : 0))
    // A hub counts as long as one of its dots does. One without any can be wanted itself.
    picture.hubs.forEach(({ id, root }, h) => {
      const own = picture.dots.flatMap((d, i) => (d.on.includes(h) ? [next[i + hubs]!] : []))
      if (own.length ? !own.includes(1) : wanted && !root && !wanted(id)) next[h] = 0
    })
    this.matching = next
    this.looked = 0
    if (this.atHome && String(matching) !== String(next)) this.go(this.whole())
    this.wake()
  }
  /** The dot whose details are open. */
  choose(id: string) {
    if (id === this.chosen) return
    this.chosen = id
    this.looked = 0
    this.reveal(this.index.get(id) ?? -1)
    this.wake()
  }
  /** Somebody points at the row of a dot elsewhere on the page. */
  light(id: string) {
    this.away = true
    this.point(this.index.get(id) ?? -1)
  }

  private relabel() {
    const { painter, physics, picture, hubs } = this
    if (!painter) return
    const order = this.order(),
      level = new Array<number>(this.ids.length).fill(2)
    const most = (of: { most: number; of: number }) => Math.min(of.most, order.length / of.of)
    order.slice(0, most(known.next)).forEach((i, n) => {
      if (physics.worth[i]! >= known.lines) level[i] = n < most(known.first) ? 0 : 1
    })
    this.labels = [...picture.hubs, ...picture.dots].map((d, i) => painter.label(d.name, level[i]!))
    this.rooms = picture.hubs.map(({ name, count = '' }) => ({
      width: painter.width(name + (count && ' ' + count), hubFont) + 2 * below.side,
      height: below.gap + below.height,
    }))
    if (hubs) this.makeRoom()
    this.looked = 0
  }
  /** Names do not get smaller with the map, so how much of it they need depends on how large it is. */
  private makeRoom(physics = this.physics) {
    const zoom = Math.max(readable, this.whole(physics).zoom)
    physics.names = this.rooms.map((r) => ({ width: r.width / zoom, height: r.height / zoom }))
  }
  /** The best connected dots first. */
  private order() {
    const { worth, hubs } = this.physics
    return this.picture.dots.map((_, i) => i + hubs).sort((a, b) => worth[b]! - worth[a]! || a - b)
  }
  /** Tells the physics which dots somebody has put somewhere. */
  private nail() {
    this.ids.forEach((id, i) => {
      const at = this.places.get(id)
      if (at || this.physics.pinned(i)) this.physics.pin(i, at && { x: at.x * unit, y: at.y })
    })
    const moved = this.ids.some((id) => this.places.has(id))
    if (moved === this.state.moved) return
    this.state = { ...this.state, moved }
    this.tell()
  }
  /** How large a dot or a hub is on the screen. */
  private largeAt(i: number) {
    const r = this.physics.radius[i]!,
      { zoom } = this.view
    return i < this.hubs ? r * scaleOf(zoom) : sizeAt(r, zoom)
  }

  /* Where the map stands */

  zoomBy(by: number, at: Point = { x: this.size.width / 2, y: this.size.height / 2 }, glide = true) {
    this.atHome = false
    this.go(zoomAt(this.goal ?? this.view, at, by), glide)
  }
  /** What counts is in view, as it was when the page opened. */
  home() {
    this.atHome = true
    this.go(this.whole())
  }
  fit = () => this.home()
  private go(view: View, glide = true) {
    this.slide = { x: 0, y: 0 }
    this.goal = view
    if (!glide || calm()) {
      this.view = view
      this.goal = undefined
    }
    const percent = Math.round(view.zoom * 100)
    if (percent !== this.state.percent) {
      this.state = { ...this.state, percent }
      this.tell()
    }
    this.wake()
  }
  private whole(at?: Spots): View {
    const { width, height } = this.size,
      { pad } = this.frame,
      { left, top, right, bottom } = this.aim(at)
    const { width: w, height: h } = this.inside()
    const zoom = between(smallest, Math.min(w / (right - left || 1), h / (bottom - top || 1)), largest)
    return {
      zoom,
      x: pad[3] + (width - pad[1] - pad[3]) / 2 - ((left + right) / 2) * zoom,
      y: pad[0] + (height - pad[0] - pad[2]) / 2 - ((top + bottom) / 2) * zoom,
    }
  }
  /** The part of the room that is for the dots themselves. */
  private inside(): Size {
    const { width, height } = this.size,
      { pad } = this.frame,
      x = Math.min(rim.x, width * rimPart),
      y = Math.min(rim.y, height * rimPart)
    return {
      width: Math.max(60, width - pad[1] - pad[3] - 2 * x),
      height: Math.max(60, height - pad[0] - pad[2] - 2 * y),
    }
  }
  /** What should be in view: what the filters leave. */
  private aim(at?: Spots) {
    const { matching } = this
    return matching.includes(1) ? this.extent((n) => !!matching[n], at) : this.box
  }
  private extent(counts: (i: number) => boolean = () => true, { x, y } = this.spots()): Box {
    const { radius, count, names } = this.physics
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    // The map does not go after a dot that is still on its way.
    const now = performance.now(),
      coming = this.rings.flatMap((r) => (r.at > now ? [r.id] : []))
    for (let i = 0; i < count; i++) {
      if (!counts(i) || coming.includes(this.ids[i]!)) continue
      const { width, height } = names[i] ?? { width: 0, height: 0 },
        side = Math.max(radius[i]!, width / 2)
      box.left = Math.min(box.left, x[i]! - side)
      box.right = Math.max(box.right, x[i]! + side)
      box.top = Math.min(box.top, y[i]! - radius[i]!)
      box.bottom = Math.max(box.bottom, y[i]! + radius[i]! + height)
    }
    return box.left <= box.right ? box : { left: 0, top: 0, right: 1, bottom: 1 }
  }
  /** Where everything is, or where it will be as soon as the picture has grown. */
  private spots(): Spots {
    return this.growth ?? this.glide ?? this.physics
  }
  /** How much wider than high the picture should be. */
  private wide() {
    const { width, height } = this.inside()
    return between(0.6, width / height, 2.2)
  }
  /** The shortest way that brings a dot and its name well into view. */
  private reveal(i: number) {
    if (i < 0) return
    const view = this.goal ?? this.view,
      { width, height } = this.size,
      { pad } = this.frame,
      { x: xs, y: ys } = this.spots(),
      at = { x: xs[i]! * view.zoom + view.x, y: ys[i]! * view.zoom + view.y }
    const by = (at: number, from: number, to: number) => (at < from ? from - at : at > to ? to - at : 0)
    const side = Math.min(90, width / 5),
      edge = Math.min(40, height / 6)
    const x = by(at.x, pad[3] + side, width - pad[1] - side),
      y = by(at.y, pad[0] + edge, height - pad[2] - edge)
    if (!x && !y) return
    this.atHome = false
    this.go({ ...view, x: view.x + x, y: view.y + y })
  }
  private layout(again = false) {
    const { room, size } = this
    if (!room) return
    const { clientWidth: width, clientHeight: height } = room
    // A page behind another one has no size.
    if (!width || !height) return void (this.size = { width: 0, height: 0 })
    if (!again && width === size.width && height === size.height) return
    this.size = { width, height }
    const { physics } = this,
      wide = this.wide()
    // In a room of another shape everything spreads out again.
    if (Math.abs(Math.log(physics.wide / wide)) > 0.12) {
      physics.wide = wide
      if (physics.count && !this.growth && !this.glide) physics.wake()
    }
    if (this.later) this.show(this.later)
    if (this.atHome) this.go(this.whole(), size.width > 0)
    else {
      // The same part of the map stays in the middle.
      const by = { x: (width - size.width) / 2, y: (height - size.height) / 2 },
        moved = (v: View) => ({ ...v, x: v.x + by.x, y: v.y + by.y })
      this.view = moved(this.view)
      this.goal = this.goal && moved(this.goal)
    }
    this.reveal(this.index.get(this.chosen) ?? -1)
    this.looked = 0
    // The picture is as large as the room at once, or it would be stretched for a moment.
    if (this.ids.length) this.paint(performance.now())
    this.wake()
  }
  private onScreen(i: number): Point {
    const { physics, view } = this
    return { x: physics.x[i]! * view.zoom + view.x, y: physics.y[i]! * view.zoom + view.y }
  }
  private onMap({ x, y }: Point): Point {
    return { x: (x - this.view.x) / this.view.zoom, y: (y - this.view.y) / this.view.zoom }
  }

  /* One picture after the other */

  private wake() {
    // A hidden map moves on when it can be seen again.
    if (this.running || this.making || !this.room || !this.size.width) return
    this.running = true
    this.last = performance.now()
    requestAnimationFrame(this.turn)
  }
  private turn = (now: number) => {
    if (this.making || !this.room || !this.size.width) return void (this.running = false)
    const time = between(0.001, (now - this.last) / 1000, 0.05)
    this.last = now
    const grows = this.grow(now) || this.glides(now),
      moved = this.physics.awake,
      moves = !grows && this.physics.step(time)
    if (moved && !grows && (!moves || now - this.measured > looking)) {
      this.measured = now
      this.box = this.extent()
      if (this.atHome && !this.held) {
        this.makeRoom()
        this.go(this.whole())
      }
    }
    const travels = this.travel(time),
      happens = this.happen(time, now)
    if (now - this.looked > (moves || travels ? looking : 0) && !grows) this.arrange(now)
    const tints = this.tint(time)
    this.paint(now)
    this.rings = this.rings.filter((r) => now - r.at < ringing && this.index.has(r.id))
    if (grows || moves || travels || happens || tints || this.sparks() || this.held || this.rings.length)
      requestAnimationFrame(this.turn)
    else this.running = false
    if (this.waits && !grows && !this.ahead && !this.held) this.show(this.waits)
  }
  private glides(now: number): boolean {
    const { glide, physics } = this
    if (!glide) return false
    const { was, x, y } = glide
    glide.from ||= now
    const part = between(0, (now - glide.from) / 1000 / gliding, 1),
      // Slow at first and at the end.
      way = part * part * part * (part * (6 * part - 15) + 10)
    was.forEach((old, i) => {
      physics.x[i] = old.x + (x[i]! - old.x) * way
      physics.y[i] = old.y + (y[i]! - old.y) * way
    })
    if (part < 1) return true
    this.glide = undefined
    return false
  }
  private grow(now: number): boolean {
    const { growth, physics } = this
    if (!growth) return false
    const { born, x, y } = growth,
      { parent } = physics
    growth.from ||= now
    const time = (now - growth.from) / 1000
    let grows = false
    for (let i = 0; i < physics.count; i++) {
      const own = time - born[i]!,
        from = parent[i]! < 0 ? i : parent[i]!
      if (own < 1) grows = true
      // Swings a little too far, and then back.
      const part =
        own <= 0 ? 0 : 1 - Math.exp(-7.4 * own) * (Math.cos(8.6 * own) + 0.86 * Math.sin(8.6 * own))
      physics.x[i] = x[from]! + (x[i]! - x[from]!) * part
      physics.y[i] = y[from]! + (y[i]! - y[from]!) * part
    }
    if (grows) return true
    physics.x.set(x)
    physics.y.set(y)
    this.growth = undefined
    return false
  }
  /** The story goes on. Tells whether something of it can still be seen. */
  private happen(time: number, now: number) {
    const { replay, rings } = this
    if (!replay) return false
    replay.step(time)
    for (const i of replay.wrote.splice(0).slice(-3))
      if (rings.length < 12) rings.push({ id: this.ids[i]!, at: now })
    // The page only shows the time, so it does not have to know every step.
    const step = replay.runs ? Math.floor(replay.part * 400) : -2
    if (step !== this.told) {
      this.told = step
      this.tell()
    }
    return replay.runs || replay.glows
  }
  /** Moves the map on its way. Tells whether it is still under way. */
  private travel(time: number) {
    const { held, goal, slide, size } = this
    if (held?.what === 'dot') {
      // At the edge of the room the map moves on, so a dot can be dragged further than that.
      const push = (at: number, room: number) =>
        at < 26 ? Math.min(13, (26 - at) / 2) : at > room - 26 ? -Math.min(13, (at - room + 26) / 2) : 0
      const by = { x: push(held.last.x, size.width), y: push(held.last.y, size.height) }
      if (by.x || by.y) this.view = { ...this.view, x: this.view.x + by.x, y: this.view.y + by.y }
      this.carry()
    }
    if (goal) {
      const { view } = this,
        part = 1 - Math.exp(-13 * time)
      const near =
        Math.abs(goal.zoom / view.zoom - 1) < 0.002 && Math.hypot(goal.x - view.x, goal.y - view.y) < 0.4
      this.view = near
        ? goal
        : {
            x: view.x + (goal.x - view.x) * part,
            y: view.y + (goal.y - view.y) * part,
            zoom: view.zoom + (goal.zoom - view.zoom) * part,
          }
      if (near) this.goal = undefined
      return true
    }
    if (!slide.x && !slide.y) return false
    this.view = drag(this.view, size, this.box, { x: slide.x * time, y: slide.y * time })
    const less = Math.exp(-4.6 * time)
    this.slide =
      Math.hypot(slide.x, slide.y) < 12 ? { x: 0, y: 0 } : { x: slide.x * less, y: slide.y * less }
    return true
  }
  /** The dot that stands out, together with those around it. */
  private active() {
    const { held } = this
    if (held?.what === 'dot') return held.i
    return this.index.get(this.pointed || this.focused || this.chosen) ?? -1
  }
  /** How many lines all others are away from a dot. What only hangs on the same hub is no friend. */
  private farFrom(i: number) {
    const { physics, hubs } = this
    if (this.circle?.of === i && this.circle.in === physics) return this.circle.far
    const near = physics.near.map((own, n) => (n < hubs && n !== i ? [] : own)),
      { far } = steps(i, near, 3)
    this.circle = { of: i, in: physics, far }
    return far
  }
  /** Something runs along the lines around the dot below the pointer. */
  private sparks() {
    const i = this.index.get(this.pointed)
    return !this.away && i !== undefined && i >= this.hubs && this.physics.degree[i]! > 0 && !calm()
  }
  /** Lets every dot come nearer to how it should look. Tells whether something still changes. */
  private tint(time: number) {
    const { ids, hubs, matching, shade, grown, named, free, growth, physics, replay } = this,
      active = this.active(),
      near = active < 0 ? undefined : physics.near[active]!,
      far = active < 0 ? undefined : this.farFrom(active),
      fade = fades[this.pointed || this.focused || this.held ? 'near' : 'open']
    const part = calm() ? 1 : 1 - Math.exp(-13 * time),
      now = growth ? (this.last - growth.from) / 1000 : 0
    let busy = false
    const come = (list: Float32Array, i: number, to: number, by = part) => {
      const way = to - list[i]!
      if (Math.abs(way) < 0.012) list[i] = to
      else {
        list[i]! += way * by
        busy = true
      }
    }
    for (let i = 0; i < ids.length; i++) {
      const here = !growth || now > growth.born[i]!,
        lit = i === active || near?.has(i),
        clear = matching[i] ? (far ? fade[far.get(i) ?? 4]! : 1) : lit ? 0.45 : 0.1
      const large = i < hubs ? 1.08 : 1.34,
        size = i === active ? large : lit && i >= hubs ? 1.1 : matching[i] ? 1 : 0.7
      // In a story, a dot only has what it has got by then.
      const level = replay && i >= hubs ? (replay.there[i] ? replay.level[i]! : -1) : 1
      come(shade, i, !here || level < 0 ? 0 : clear * (level ? 1 : 0.34))
      come(
        grown,
        i,
        !here || level < 0 ? 0 : size * (0.3 + 0.7 * level) * (1 + 0.3 * (replay?.heat[i] ?? 0)),
      )
      come(named, i, free[i] && !growth && level >= 0 ? 1 : 0)
    }
    for (const g of this.gone) g.left -= time * 5
    this.gone = this.gone.filter((g) => g.left > 0)
    return busy || this.gone.length > 0
  }
  /** Finds out which names have room, and where. */
  private arrange(now: number) {
    this.looked = now
    const { physics, labels, size, matching, side, free, named, hubs, rooms } = this,
      active = this.active(),
      near = active < 0 ? undefined : physics.near[active]!
    const inside = (p: Point) =>
      p.x > -20 && p.y > -10 && p.x < size.width + 20 && p.y < size.height + 10
    const at = this.ids.map((_, i) => this.onScreen(i)),
      large = at.map((_, i) => this.largeAt(i)),
      about = (i: number) => !near || i === active || near.has(i)
    // Everything is named while nothing stands out, and then only what is around that.
    const wanted = this.order().filter(
      (i) => inside(at[i]!) && matching[i]! + +(i === active) > 0 && about(i),
    )
    wanted.sort((a, b) => +(b === active) - +(a === active))
    const order = wanted.slice(0, 260)
    // The names of the hubs come first, and those with the most dots before the others.
    const heads = rooms
      .map((_, i) => i)
      .filter((i) => inside(at[i]!) && matching[i])
      .sort((a, b) => physics.near[b]!.size - physics.near[a]!.size)
    const things = at.flatMap((p, i): Area[] =>
      inside(p) && (i < hubs || about(i))
        ? [
            {
              ...p,
              width: 2 * large[i]!,
              height: 2 * large[i]!,
              minor: i >= hubs && labels[i]!.level === 2,
            },
          ]
        : [],
    )
    // A name stays on its side as long as there is room.
    const sides = order.map((i) =>
      named[i]! > 0.3 ? [side[i]!, ...[0, 1, 2, 3].filter((s) => s !== side[i])] : [0, 1, 2, 3],
    )
    const names = order.map((i, n): Name => {
      const label = labels[i]!,
        p = at[i]!
      return {
        width: label.width + 8,
        height: levels[label.level]!.height,
        places: sides[n]!.map((s) => {
          const by = besides(s, large[i]!, label),
            x = p.x + by.x,
            out = Math.abs(x - size.width / 2) + label.width / 2 > size.width / 2 - 6
          // A name that is cut off at the edge says nothing.
          return { x: out ? NaN : x, y: p.y + by.y }
        }),
        major: i === active || label.level < 2,
      }
    })
    // Below the hub if it can be, else above.
    const under = heads.map((i): Name => {
      const { width, height } = rooms[i]!,
        { x, y } = at[i]!,
        away = large[i]! + height / 2 + 1
      const places = [y + away, y - away].map((y) => ({ x, y }))
      return { width, height, places, major: true }
    })
    const faces = things.slice(0, at.slice(0, hubs).filter(inside).length)
    // What stands out has its name in any case, so the other ones keep away from it.
    const first = active >= hubs && order[0] === active ? names[0]! : undefined,
      place = first && Math.max(legible([first], faces)[0]!, 0),
      taken: Area[] = first
        ? [{ ...first.places[place!]!, width: first.width, height: first.height }]
        : []
    const shown = legible(under, [...faces, ...taken])
    under.forEach(({ width, height, places }, n) => {
      const place = shown[n]!
      if (place < 0) return
      taken.push({ ...places[place]!, width, height })
      if (place !== side[heads[n]!]) named[heads[n]!] = 0
      side[heads[n]!] = place
    })
    const found = legible(first ? names.slice(1) : names, [...taken, ...things])
    if (first) found.unshift(place!)
    free.fill(0)
    heads.forEach((i, n) => (free[i] = shown[n]! < 0 && i !== active ? 0 : 1))
    order.forEach((i, n) => {
      const place = found[n]!
      if (place < 0) return
      free[i] = 1
      const next = sides[n]![place]!
      if (next !== side[i]) named[i] = 0
      side[i] = next
    })
  }
  private paint(now: number) {
    const { painter, room, physics, view, picture, hubs } = this
    if (!painter || !room) return
    room.style.backgroundPosition = `${view.x}px ${view.y}px`
    let dot = 24 * view.zoom
    while (dot < 16) dot *= 2
    while (dot > 40) dot /= 2
    room.style.backgroundSize = `${dot}px ${dot}px`
    this.faces()
    painter.draw({
      ...this.size,
      sharp: devicePixelRatio,
      view,
      ...{ hubs, dots: picture.dots, root: picture.hubs.findIndex((h) => h.root) },
      ...{ x: physics.x, y: physics.y, radius: physics.radius },
      ...{ shade: this.shade, size: this.grown, named: this.named, side: this.side },
      ...{ colors: picture.hubs.map((h) => h.color), inks: picture.inks },
      ...{ names: this.labels, wires: this.wires, gone: this.gone },
      ...{ holds: picture.holds, circles: picture.circles },
      heat: this.replay?.heat,
      flashes: this.replay?.flashes ?? [],
      pinned: (i) => physics.pinned(i),
      active: this.active(),
      chosen: this.index.get(this.chosen) ?? -1,
      focused: this.index.get(this.focused) ?? -1,
      rings: this.rings.flatMap(({ id, at }) =>
        now < at ? [] : [{ i: this.index.get(id)!, part: (now - at) / ringing }],
      ),
      time: this.sparks() ? now / 1000 : undefined,
    })
  }
  /** Puts the elements of the hubs where the hubs are. */
  private faces() {
    const { layer, hubs, shade, grown, named, side, view, focused, ids } = this
    if (!layer) return
    const scale = scaleOf(view.zoom)
    for (let i = 0; i < hubs; i++) {
      const el = layer.children[i] as HTMLElement | undefined
      if (!el) return
      const { x, y } = this.onScreen(i),
        [face, name] = el.children as unknown as [HTMLElement, HTMLElement]
      el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`
      el.style.opacity = shade[i]!.toFixed(3)
      face.style.scale = (scale * grown[i]!).toFixed(3)
      const away = this.largeAt(i) + below.gap
      name.style.translate = `-50% ${(side[i] ? -away - below.height : away).toFixed(2)}px`
      name.style.opacity = named[i]!.toFixed(3)
      el.toggleAttribute('data-focus', ids[i] === focused)
    }
  }

  /* The mouse, a finger or a pen */

  private inRoom({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const { left, top } = this.room!.getBoundingClientRect()
    return { x: clientX - left, y: clientY - top }
  }
  /** The dot at a point, or the one whose name is there. */
  private at(p: Point) {
    const { physics, matching, named, labels, side, hubs, rooms } = this
    let best = -1,
      least = Infinity
    for (let i = 0; i < physics.count; i++) {
      const at = this.onScreen(i)
      const far = Math.hypot(at.x - p.x, at.y - p.y) - this.largeAt(i)
      if (far > (matching[i] ? reach : 0) || far >= least) continue
      least = far
      best = i
    }
    if (best >= 0) return best
    return this.ids.findIndex((_, i) => {
      if (named[i]! < 0.5) return false
      const at = this.onScreen(i),
        large = this.largeAt(i)
      const { width, height } =
        i < hubs ? rooms[i]! : { ...labels[i]!, height: levels[labels[i]!.level]!.height }
      const by = i < hubs ? { x: 0, y: large + height / 2 } : besides(side[i]!, large, labels[i]!)
      return Math.abs(at.x + by.x - p.x) < width / 2 + 3 && Math.abs(at.y + by.y - p.y) < height / 2
    })
  }
  private point(i: number) {
    const id = this.ids[i] ?? ''
    if (id === this.pointed) return
    this.pointed = id
    if (this.room) this.room.dataset.over = id && 'dot'
    this.looked = 0
    this.tell()
    this.wake()
  }
  private press = (e: PointerEvent) => {
    if (this.held || !e.isPrimary || (e.button !== 0 && e.button !== 1)) return
    const at = this.inRoom(e)
    this.slide = { x: 0, y: 0 }
    this.pressed = { pointer: e.pointerId, at, i: this.at(at), map: e.button === 1 }
  }
  private move = (e: PointerEvent) => {
    const { pressed } = this,
      at = this.inRoom(e)
    this.away = false
    if (pressed?.pointer === e.pointerId) {
      if (!e.buttons) this.pressed = undefined
      else if (Math.hypot(at.x - pressed.at.x, at.y - pressed.at.y) < slack) return
      else {
        this.pressed = undefined
        this.take(pressed)
      }
    }
    const { held } = this
    if (!held) return this.point(e.pointerType === 'touch' ? -1 : this.at(at))
    if (held.pointer !== e.pointerId) return
    held.way.add(at)
    if (held.what === 'map')
      this.view = drag(this.view, this.size, this.box, { x: at.x - held.last.x, y: at.y - held.last.y })
    held.last = at
    this.wake()
  }
  /** Starts to drag what was pressed: a dot, or else the map. */
  private take({ pointer, at, i, map }: NonNullable<GraphBoard['pressed']>) {
    const room = this.room!,
      way = new Track()
    way.add(at)
    this.goal = undefined
    this.atHome = false
    if (map || i < 0) {
      this.held = { what: 'map', pointer, last: at, way }
      this.point(-1)
    } else {
      const { physics } = this,
        on = this.onMap(at)
      // From here on the forces decide where everything is.
      this.growth = this.ahead = this.glide = undefined
      this.held = {
        ...{ what: 'dot', pointer, i, last: at, way, before: this.places },
        off: { x: physics.x[i]! - on.x, y: physics.y[i]! - on.y },
      }
      this.point(i)
    }
    room.dataset.dragging = this.held.what
    room.setPointerCapture(pointer)
    this.wake()
  }
  /** The dot stays below the pointer. */
  private carry() {
    const { held, physics } = this
    if (held?.what !== 'dot') return
    const on = this.onMap(held.last),
      to = { x: on.x + held.off.x, y: on.y + held.off.y }
    if (physics.awake || to.x !== physics.x[held.i] || to.y !== physics.y[held.i])
      physics.hold(held.i, to)
  }
  private release = (e: PointerEvent) => {
    const { pressed, held } = this
    if (pressed?.pointer === e.pointerId) {
      this.pressed = undefined
      const id = this.ids[pressed.i]
      if (id && e.type === 'pointerup' && !pressed.map) this.open(id)
    }
    if (held?.pointer === e.pointerId) this.drop(true)
  }
  private drop(stay: boolean) {
    const { held, room, physics, view } = this
    this.pressed = undefined
    if (!held) return
    const speed = held.way.speed()
    this.held = undefined
    delete room!.dataset.dragging
    this.wake()
    if (held.what === 'map') {
      if (!calm() && Math.hypot(speed.x, speed.y) > 120) this.slide = speed
      return
    }
    const id = this.ids[held.i]!,
      flies = Math.hypot(speed.x, speed.y) > thrown && !calm()
    physics.release(flies && stay ? { x: speed.x / view.zoom, y: speed.y / view.zoom } : undefined)
    if (!stay) return
    this.put(id, flies ? undefined : { x: physics.x[held.i]!, y: physics.y[held.i]! })
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    const lines = e.deltaMode ? 20 : 1,
      by = { x: e.deltaX * lines, y: e.deltaY * lines },
      at = this.inRoom(e)
    // Two fingers that are spread on a touchpad arrive as a wheel with Ctrl, in small steps.
    if (e.ctrlKey || e.metaKey)
      return this.zoomBy(Math.exp(-by.y * (Math.abs(by.y) < 40 ? 0.01 : 0.002)), at)
    // A wheel has nothing to scroll here, so it zooms. Two fingers on a touchpad move the map.
    const wheel = !by.x && Number.isInteger(by.y) && Math.abs(by.y) >= 60
    if (wheel && !e.shiftKey) return this.zoomBy(Math.exp(-between(-240, by.y, 240) * 0.0018), at)
    if (e.shiftKey && !by.x) [by.x, by.y] = [by.y, 0]
    this.atHome = false
    this.goal = undefined
    this.slide = { x: 0, y: 0 }
    this.view = drag(this.view, this.size, this.box, { x: -by.x, y: -by.y })
    this.wake()
  }

  /* Where somebody has put the dots */

  /** Keeps a dot at a place, or lets it go. */
  private put(id: string, at?: Spot) {
    const places = new Map(this.places)
    places.delete(id)
    if (at) places.set(id, { x: at.x / unit, y: at.y })
    if (!at && !this.places.has(id)) return
    this.keep(places)
  }
  private keep(places: Places) {
    this.history.push(this.places)
    this.places = places
    savePlaces(this.picture.key, places)
    this.nail()
    this.wake()
  }
  /** Lets go of all dots. They find their places by themselves. */
  tidy() {
    this.keep(new Map())
    this.home()
    // Ctrl+Z brings the arrangement back.
    this.room?.focus({ preventScroll: true })
  }
  private undo() {
    const before = this.history.pop()
    if (!before) return
    this.places = before
    savePlaces(this.picture.key, before)
    this.nail()
    this.wake()
  }

  /* The keyboard */

  private key = (e: KeyboardEvent) => {
    if (e.altKey) return
    const { key } = e
    if (e.ctrlKey || e.metaKey) {
      if (key.toLowerCase() !== 'z' || e.shiftKey || !this.history.length) return
      e.preventDefault()
      return this.undo()
    }
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key],
      own = this.index.get(this.focused) ?? -1
    if (arrow) {
      e.preventDefault()
      const [x, y] = arrow as [number, number]
      if (!e.shiftKey || own < 0) return this.focus(this.next(own, x, y))
      const { physics } = this
      this.put(this.focused, { x: physics.x[own]! + x * stride, y: physics.y[own]! + y * stride })
      this.reveal(own)
    } else if ((key === 'Enter' || key === ' ') && own >= 0) {
      e.preventDefault()
      this.open(this.focused)
    } else if (key === '+' || key === '=') this.zoomBy(1.2)
    else if (key === '-') this.zoomBy(1 / 1.2)
    else if (key === '0') this.home()
  }
  /** The nearest dot in a direction. The first one is what is open, or the best connected one. */
  private next(from: number, x: number, y: number) {
    const { physics, matching } = this
    if (from < 0) return this.index.get(this.chosen) ?? matching.indexOf(1)
    let best = from,
      least = Infinity
    for (let i = 0; i < physics.count; i++) {
      const dx = physics.x[i]! - physics.x[from]!,
        dy = physics.y[i]! - physics.y[from]!,
        ahead = dx * x + dy * y,
        aside = Math.abs(dx * y - dy * x)
      if (i === from || !matching[i] || ahead <= 0 || aside > ahead * 1.6) continue
      const far = ahead + 2.2 * aside
      if (far >= least) continue
      least = far
      best = i
    }
    return best
  }
  private focus(i: number) {
    const id = this.ids[i] ?? ''
    if (id === this.focused) return
    this.focused = id
    this.looked = 0
    this.reveal(i)
    this.tell()
    this.wake()
  }
  /** Leaves a drag, and nothing else. */
  private escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || this.held?.what !== 'dot') return
    // An open panel listens at the same place.
    e.stopImmediatePropagation()
    this.drop(false)
  }
}

/** All that decides where the dots are going to be, apart from the lines. */
const ofAll = ({ hubs, dots }: Picture) => [
  ...hubs.map((h) => h.id),
  ...dots.map((d) => [d.id, d.on, d.worth, d.circle].join(' ')),
]
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
