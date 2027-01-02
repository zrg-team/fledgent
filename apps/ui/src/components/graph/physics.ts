/** Two dots that are connected, by their numbers. */
export type Wire = readonly [number, number]
export type Spot = { x: number; y: number }

/* Lengths are pixels at full size, and times are seconds. */

/** This far apart are two dots that nothing but the others holds in place. */
const gap = 47
/** A crowd of dots is as large as so many squares of this size, with one for each of them. */
const share = 0.276
/** How fast a stretched line pulls back, and how fast the dots sink to the middle or to their hub. */
const spring = 8.5,
  sink = 4.2
/** Dots of different hubs push each other this much less, so each hub stays in the middle of its own. */
const apart = 0.3
/** Between the dots of two hubs there is at least this much room. */
const aisle = 26
/** Around a hub so much room stays free. A dot that is nearer goes away from it this much faster. */
const ring = 24,
  shy = 3
/** What slows everything down. */
const air = 4.6
/** From here on all forces fade, so that a crowd does not creep for ever. */
const lively = 1.5,
  fading = 0.6
/** Nothing is faster than this. */
const fastest = 2600
/** Shorter steps than this one are exact enough. */
const longest = 1 / 100
/** All dots are at rest when none of them is faster than this for a moment. */
const still = 4
/** How fast a dot goes to its seat, compared with how fast others sink to their hub. */
const settles = 1.5
/** How hard the hub in the middle keeps them off. */
const keeps = 900
/** What counts most is as large as one with so many lines. */
const mostLines = 14
/** The golden angle. Points that follow it fill a circle evenly. */
export const turn = Math.PI * (3 - Math.sqrt(5))
/** A picture is at rest after so many steps, or good enough. */
const steps = 280

/** How many others each one is connected with. */
export function degrees(count: number, wires: readonly Wire[]) {
  const all = new Array<number>(count).fill(0)
  for (const [a, b] of wires) {
    all[a]!++
    all[b]!++
  }
  return all
}

/** The middle of all spots, and how far they reach from there. */
export function around(at: readonly Spot[]) {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of at) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (left > right) return { x: 0, y: 0, width: 0, height: 0 }
  return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
}

/**
 * The first dots can be hubs, on which the others hang. A dot sinks to its hub instead of the middle
 * and takes the hub along. One with several hubs is between them.
 */
export type Hubs = {
  /** From the middle of each hub to its edge. */
  sizes: readonly number[]
  /** The hub in the middle, on which the other ones hang. */
  root?: number
  /** The hubs of a dot that is no hub itself. */
  on: (i: number) => readonly number[]
}
/** What is known about the dots beside their lines. Without it, only the lines decide. */
export type Weights = {
  /** From 0 to 1, how much a dot counts. It is as large as that. */
  worth?: (i: number) => number | undefined
  /** From 0 to 1, how much each line holds. A strong one is short. */
  holds?: readonly number[]
  /** Where a dot belongs, seen from the hub in the middle. */
  seats?: readonly Spot[]
}
/** What stands below a hub: its name. Nothing lies on it. */
export type Room = { width: number; height: number }

/**
 * Dots that push each other away, and lines that pull like springs. All dots sink to the middle, so
 * none gets lost, and the air brings everything to rest. The same dots and lines always end up in
 * the same picture.
 */
export class Physics {
  readonly x: Float64Array
  readonly y: Float64Array
  readonly vx: Float64Array
  readonly vy: Float64Array
  /** From the middle of a dot to its edge. */
  readonly radius: Float64Array
  readonly degree: number[]
  /** How much each dot counts, in lines. */
  readonly worth: readonly number[]
  /** Those that each dot is connected with, by a line or as its hub. */
  readonly near: Set<number>[]
  /** So many of the dots are hubs. */
  readonly hubs: number
  /** The rooms below the hubs, in the same order. */
  names: readonly Room[] = []
  /** The one that each dot grows out of, or -1. */
  readonly parent: Int32Array
  /** How many lines are between a dot and the one with which its part of the picture began. */
  readonly depth: Int32Array
  private readonly ax: Float64Array
  private readonly ay: Float64Array
  private readonly mass: Float64Array
  private readonly push: Float64Array
  private readonly rest: Float64Array
  private readonly stiff: Float64Array
  private readonly pins: (Spot | undefined)[]
  private readonly root: number
  private readonly seats: readonly Spot[] | undefined
  /** The hubs of each dot. */
  private readonly on: readonly number[][]
  /** Dots with the same hubs have the same number. */
  private readonly group: Int32Array
  /** How far those of a hub reach around it. */
  private readonly reach: Float64Array
  /** The lines from the hub in the middle to the other ones, and how long they are. */
  private readonly arms: { hub: number; long: number }[] = []
  private held = -1
  /** The time since something was touched, and the time without a movement. */
  private age = 0
  private calm = 0
  awake = true

  /**
   * `wide` is how much wider than high the picture is. A dot that was there before stays where it
   * was, and a new one begins next to one that it is connected with.
   */
  constructor(
    readonly count: number,
    readonly wires: readonly Wire[],
    public wide = 1,
    before: (i: number) => (Spot & { vx?: number; vy?: number }) | undefined = () => undefined,
    { sizes, root = -1, on }: Hubs = { sizes: [], on: () => [] },
    { worth, holds, seats }: Weights = {},
  ) {
    const list = () => new Float64Array(count)
    this.hubs = sizes.length
    this.root = root
    this.seats = root < 0 ? undefined : seats
    this.on = Array.from({ length: count }, (_, i) => (i < this.hubs ? [] : [...on(i)]))
    this.x = list()
    this.y = list()
    this.vx = list()
    this.vy = list()
    this.ax = list()
    this.ay = list()
    this.degree = degrees(count, wires)
    /** How many hang on each hub. One that hangs on two of them counts half for each. */
    const own = list()
    for (const hubs of this.on) for (const h of hubs) own[h]! += 1 / hubs.length
    const known = Array.from({ length: count }, (_, i) => (i < this.hubs ? undefined : worth?.(i)))
    this.worth = this.degree.map((d, i) => (known[i] === undefined ? d : known[i] * mostLines))
    const weight = this.worth.map((d, i) => (i < this.hubs ? own[i]! : d))
    this.radius = Float64Array.from(this.degree, (d, i) => {
      const part = known[i]
      return (
        sizes[i] ?? (part === undefined ? 4 + Math.min(10, 1.75 * Math.sqrt(d)) : 3.4 + 19 * part ** 2.1)
      )
    })
    this.push = Float64Array.from(weight, (d) => 1 + 0.3 * Math.sqrt(d))
    this.mass = Float64Array.from(weight, (d) => 1 + 0.3 * d)
    this.reach = Float64Array.from(sizes, (r, h) =>
      Math.hypot(r + ring, gap * Math.sqrt(share * own[h]!)),
    )
    const groups = new Map<string, number>()
    this.group = Int32Array.from(this.on, (hubs, i) => {
      const key = i < this.hubs ? String(i) : String(hubs)
      if (!groups.has(key)) groups.set(key, groups.size)
      return groups.get(key)!
    })
    this.pins = new Array<undefined>(count).fill(undefined)
    this.near = Array.from({ length: count }, () => new Set<number>())
    for (const [a, b] of wires) {
      this.near[a]!.add(b)
      this.near[b]!.add(a)
    }
    this.rest = new Float64Array(wires.length)
    this.stiff = new Float64Array(wires.length)
    wires.forEach(([a, b], n) => {
      const least = Math.min(this.degree[a]!, this.degree[b]!),
        [m, w] = [this.mass[a]!, this.mass[b]!],
        hold = holds?.[n],
        close = this.close(a, b)
      const same = this.group[a] === this.group[b]
      this.rest[n] = this.radius[a]! + this.radius[b]! + 16 + (1.6 - close) * (14 + 6 * Math.sqrt(least))
      this.stiff[n] = (spring * spring * ((m * w) / (m + w)) * (0.2 + 1.5 * close)) / Math.sqrt(least)
      if (hold !== undefined) {
        this.rest[n] = this.radius[a]! + this.radius[b]! + 14 + (1 - hold) * 64
        this.stiff[n] = (spring * spring * ((m * w) / (m + w)) * (0.12 + 1.7 * hold)) / Math.sqrt(least)
      }
      // A line between two hubs' dots is long and weak, or it would pull the hubs into each other.
      if (!same) this.stiff[n]! *= 0.09
    })
    this.on.forEach((hubs, i) => {
      for (const h of hubs) {
        this.near[h]!.add(i)
        this.near[i]!.add(h)
      }
    })
    for (let h = 0; root >= 0 && h < this.hubs; h++) {
      if (h === root) continue
      this.arms.push({ hub: h, long: this.reach[root]! + this.reach[h]! + aisle })
      this.near[h]!.add(root)
      this.near[root]!.add(h)
    }
    this.parent = new Int32Array(count).fill(-1)
    this.depth = new Int32Array(count)
    this.begin(before)
  }
  /**
   * From 0 to 1, how many of those around the two are connected with both. A line within a circle of
   * friends is short and strong, and one to another circle is long and weak, so the circles show.
   */
  private close(a: number, b: number) {
    const [few, many] = [this.near[a]!, this.near[b]!].sort((x, y) => x.size - y.size) as [
      Set<number>,
      Set<number>,
    ]
    if (few.size < 2) return 1
    let both = 0
    for (const i of few) if (many.has(i)) both++
    return Math.min(1, (both + 0.3) / (few.size - 1))
  }

  /** Hubs come first, then those with the most lines, and the others next to them. */
  private begin(before: (i: number) => (Spot & { vx?: number; vy?: number }) | undefined) {
    const { count, worth, near, x, y, hubs, root, reach, seats } = this
    const rank = (i: number) => (i === root ? 0 : i < hubs ? 1 : 2)
    const strongest = (a: number, b: number) => rank(a) - rank(b) || worth[b]! - worth[a]! || a - b
    const order = Array.from({ length: count }, (_, i) => i).sort(strongest)
    const seen = new Uint8Array(count)
    let n = 0
    const put = (i: number, from: number) => {
      seen[i] = 1
      this.parent[i] = from
      this.depth[i] = from < 0 ? 0 : this.depth[from]! + 1
      const old = before(i)
      if (old) {
        x[i] = old.x
        y[i] = old.y
        this.vx[i] = old.vx ?? 0
        this.vy[i] = old.vy ?? 0
        return
      }
      const seat = i < hubs ? undefined : seats?.[i - hubs]
      if (seat) {
        x[i] = x[root]! + seat.x * this.wide ** 0.45
        y[i] = y[root]! + seat.y / this.wide ** 0.45
        return
      }
      const angle = n++ * turn,
        both = i < hubs && from >= 0 && from < hubs
      const far = both ? reach[i]! + reach[from]! + aisle : from < 0 ? Math.sqrt(n) * gap * 0.55 : gap
      x[i] = (from < 0 ? 0 : x[from]!) + Math.cos(angle) * far * Math.sqrt(this.wide)
      y[i] = (from < 0 ? 0 : y[from]!) + (Math.sin(angle) * far) / Math.sqrt(this.wide)
    }
    for (const first of order) {
      if (seen[first]) continue
      put(first, -1)
      const line = [first]
      for (const i of line)
        for (const j of [...near[i]!].sort(strongest))
          if (!seen[j]) {
            put(j, i)
            line.push(j)
          }
    }
  }

  /** Goes to the end of the movement at once. */
  settle() {
    const way = this.settling()
    while (!way.next().done);
  }
  /** The same step by step, for a page that has to answer meanwhile. */
  *settling(): Generator<void> {
    const { count } = this
    // Very many dots have to be good enough earlier, or the page would wait for them.
    const most = Math.min(steps, Math.ceil(6e7 / Math.max(1, count * count)))
    this.wake()
    // The forces do not fade until everything has found its place.
    this.age = -Infinity
    for (let n = 0; n < most && this.awake; n++) {
      this.tick(1 / 60, n < most / 2 ? 1 : 2)
      yield
    }
    this.stop()
  }
  /** One with the same forces that finds its own places, while this one stays as it is. */
  twin(): Physics {
    const { x, y, vx, vy, ax, ay, pins } = this
    return Object.assign(Object.create(Physics.prototype) as Physics, this, {
      ...{ x: x.slice(), y: y.slice(), vx: vx.slice(), vy: vy.slice() },
      ...{ ax: ax.slice(), ay: ay.slice(), pins: [...pins] },
    })
  }
  /** Stays where it is until something wakes it. */
  stop() {
    this.vx.fill(0)
    this.vy.fill(0)
    this.awake = false
  }
  /** After a `large` change everything has more time until the forces fade. */
  wake(large = false) {
    this.age = large ? -1.2 : 0
    this.calm = 0
    this.awake = true
  }
  /** Moves everything on by so many seconds. Tells whether something still moves. */
  step(time: number) {
    if (!this.awake) return false
    const parts = Math.ceil(time / longest)
    for (let n = 0; n < parts; n++) this.tick(time / parts)
    return this.awake
  }

  /** Somebody has this dot in their hand. The others have to go along with it. */
  hold(i: number, at: Spot) {
    if (this.held !== i) this.held = i
    this.x[i] = at.x
    this.y[i] = at.y
    this.vx[i] = this.vy[i] = 0
    this.wake()
  }
  /** Lets go of it. With a speed, it flies on. */
  release(speed: Spot = { x: 0, y: 0 }) {
    const { held } = this
    if (held < 0) return
    this.vx[held] = speed.x
    this.vy[held] = speed.y
    this.held = -1
    this.wake()
  }
  /** Keeps a dot at a place, or lets it go again. */
  pin(i: number, at?: Spot) {
    this.pins[i] = at
    this.wake()
  }
  pinned(i: number) {
    return !!this.pins[i]
  }

  private tick(dt: number, thick = 1) {
    const { count, x, y, vx, vy, ax, ay, mass, push, radius, held, pins, hubs, group, reach } = this
    ax.fill(0)
    ay.fill(0)
    const down = sink * sink,
      force = down * gap * gap * share,
      soft = 60
    // In a wide window everything reaches further to the sides, where names need more room as well.
    const flat = this.wide ** -0.9,
      steep = 1 / flat
    // Every two dots push each other away, the more the nearer they are.
    for (let i = 0; i < count; i++) {
      const xi = x[i]!,
        yi = y[i]!,
        own = force * push[i]!,
        edge = radius[i]! + 4
      let sumX = 0,
        sumY = 0
      for (let j = i + 1; j < count; j++) {
        const dx = xi - x[j]!,
          dy = yi - y[j]!
        const far = flat * dx * dx + steep * dy * dy + soft
        let by = (own * push[j]!) / far
        if (group[i] !== group[j]) by *= apart
        if (j < hubs) {
          // Each hub needs room for all that hang on it.
          const room = reach[i]! + reach[j]! + aisle
          if (far < room * room) by += (40 * (room - Math.sqrt(far))) / room
        }
        let fx = by * flat * dx,
          fy = by * steep * dy
        const touch = edge + radius[j]!,
          square = dx * dx + dy * dy
        // None lies on another one.
        if (square < touch * touch) {
          const more = (900 * (touch - Math.sqrt(square))) / touch
          fx += more * dx
          fy += more * dy
        }
        sumX += fx
        sumY += fy
        ax[j]! -= fx
        ay[j]! -= fy
      }
      ax[i]! += sumX
      ay[i]! += sumY
    }
    this.hang(flat, steep, down)
    this.keepNames()
    this.pull(flat, steep)
    const slow = Math.exp(-air * thick * dt),
      warm = dt * Math.exp(-Math.max(0, this.age - lively) / fading)
    let top = 0
    for (let i = 0; i < count; i++) {
      const pin = pins[i]
      if (i === held) continue
      if (pin) {
        // It goes to its place and does not mind the others.
        const part = 1 - Math.exp(-12 * dt)
        const dx = (pin.x - x[i]!) * part,
          dy = (pin.y - y[i]!) * part
        x[i]! += dx
        y[i]! += dy
        vx[i] = dx / dt
        vy[i] = dy / dt
      } else {
        // What pushes more also sinks more, so all of them fill the same room. The rest of its mass
        // only makes a dot slow to start and hard to stop.
        const m = mass[i]!,
          way = this.on[i]!.length ? 0 : (push[i]! / m) * (i < hubs && i !== this.root ? 0.3 : 1)
        const goX = down * flat * x[i]!,
          goY = down * steep * y[i]!
        let u = (vx[i]! + (ax[i]! / m - goX * way) * warm) * slow,
          v = (vy[i]! + (ay[i]! / m - goY * way) * warm) * slow
        const speed = Math.sqrt(u * u + v * v)
        if (speed > fastest) {
          u *= fastest / speed
          v *= fastest / speed
        }
        vx[i] = u
        vy[i] = v
        x[i]! += u * dt
        y[i]! += v * dt
      }
      top = Math.max(top, vx[i]! * vx[i]! + vy[i]! * vy[i]!)
    }
    this.age += dt
    this.calm = top < still * still ? this.calm + dt : 0
    if (this.calm > 0.12) this.stop()
  }
  /** Dots sink to the ring around their hubs, and hubs keep their distance from the one in the middle. */
  private hang(flat: number, steep: number, down: number) {
    const { count, on, push, mass, radius, x, y, ax, ay, hubs, root, arms, seats } = this
    for (let i = hubs; i < count; i++) {
      const seat = seats?.[i - hubs]
      if (seat) {
        // The way to it is as long as it looks, so the picture is as wide as its window.
        const by = settles * down * push[i]!
        ax[i]! += by * flat * (x[root]! + seat.x / Math.sqrt(flat) - x[i]!)
        ay[i]! += by * steep * (y[root]! + seat.y / Math.sqrt(steep) - y[i]!)
        // Its friends pull it along, but never onto the hub.
        const dx = x[i]! - x[root]!,
          dy = y[i]! - y[root]!,
          d = Math.hypot(dx, dy) || 0.01,
          near = radius[root]! + ring + radius[i]! - d
        if (near > 0) {
          ax[i]! += (keeps * near * dx) / d
          ay[i]! += (keeps * near * dy) / d
        }
        continue
      }
      const own = on[i]!
      for (const h of own) {
        const dx = x[h]! - x[i]!,
          dy = y[h]! - y[i]!,
          d = Math.sqrt(flat * dx * dx + steep * dy * dy) || 0.01,
          far = d - radius[h]! - ring
        const by = (down * push[i]! * far * (far < 0 ? shy : 1)) / d / own.length,
          fx = by * flat * dx,
          fy = by * steep * dy
        ax[i]! += fx
        ay[i]! += fy
        ax[h]! -= fx
        ay[h]! -= fy
      }
    }
    for (const { hub, long } of arms) {
      const dx = x[root]! - x[hub]!,
        dy = y[root]! - y[hub]!,
        d = Math.sqrt(flat * dx * dx + steep * dy * dy) || 0.01
      const by = (down * mass[hub]! * (d - long)) / d
      ax[hub]! += by * flat * dx
      ay[hub]! += by * steep * dy
      ax[root]! -= by * flat * dx
      ay[root]! -= by * steep * dy
    }
  }
  /** Moves away what lies on the name of a hub: past its end or below it, whichever is nearer. */
  private keepNames() {
    const { names, count, radius, x, y, ax, ay } = this
    for (let h = 0; h < names.length; h++) {
      const { width, height } = names[h]!,
        top = radius[h]!
      for (let i = 0; i < count; i++) {
        const dx = x[i]! - x[h]!,
          dy = y[i]! - y[h]!,
          edge = radius[i]! + 3
        const aside = width / 2 + edge - Math.abs(dx),
          below = top + height + edge - dy
        if (i === h || aside <= 0 || below <= 0 || dy < top * 0.6) continue
        const fx = aside < below ? 700 * aside * Math.sign(dx || 1) : 0,
          fy = aside < below ? 0 : 700 * below
        ax[i]! += fx
        ay[i]! += fy
        ax[h]! -= fx
        ay[h]! -= fy
      }
    }
  }
  private pull(flat: number, steep: number) {
    const { wires, x, y, ax, ay, rest, stiff } = this
    for (let n = 0; n < wires.length; n++) {
      const [i, j] = wires[n]!
      const dx = x[j]! - x[i]!,
        dy = y[j]! - y[i]!,
        d = Math.sqrt(flat * dx * dx + steep * dy * dy) || 0.01
      const by = (stiff[n]! * (d - rest[n]!)) / d
      ax[i]! += by * flat * dx
      ay[i]! += by * steep * dy
      ax[j]! -= by * flat * dx
      ay[j]! -= by * steep * dy
    }
  }
}
