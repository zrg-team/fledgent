/** What happened to the dots of a map, by their IDs. Times go from 0 to 1. */
export type Story = {
  /** The oldest first. */
  events: readonly { at: number; read: readonly string[]; wrote: readonly string[] }[]
  /** When a dot came that was not there from the start. */
  born: ReadonlyMap<string, number>
  /** How long all of it takes, in seconds. */
  long: number
}
/** A light that runs between two dots that were used at once. `left` goes from 1 to 0. */
export type Flash = { a: number; b: number; left: number }

/** How fast a light goes out. */
const cools = 1.7,
  fades = 1.9
/** So many dots of one event are connected by a light. More would be a ball of wool. */
const most = 7

/** Plays a story on a map. It only says how each dot is at a moment, and the board shows that. */
export class Replay {
  part = 0
  runs = true
  /** From 0 to 1: how warm a dot is from being used, and how much of its use has happened. */
  readonly heat: Float32Array
  readonly level: Float32Array
  /** Whether a dot has come by now. */
  readonly there: Uint8Array
  flashes: Flash[] = []
  /** Dots that were changed since somebody has asked. */
  wrote: number[] = []
  /** So many events are over. */
  seen = 0
  private readonly events: readonly { at: number; read: number[]; wrote: number[] }[]
  private readonly count: Float32Array
  private readonly all: Float32Array
  private readonly born: Float32Array

  constructor(
    readonly story: Story,
    index: ReadonlyMap<string, number>,
    count: number,
    /** Nothing flashes for somebody who does not want that. */
    private readonly calm: boolean,
  ) {
    const own = (ids: readonly string[]) => ids.flatMap((id) => index.get(id) ?? [])
    this.events = story.events.map(({ at, read, wrote }) => ({ at, read: own(read), wrote: own(wrote) }))
    this.heat = new Float32Array(count)
    this.level = new Float32Array(count)
    this.there = new Uint8Array(count)
    this.count = new Float32Array(count)
    this.all = new Float32Array(count)
    this.born = new Float32Array(count)
    for (const { read } of this.events) for (const i of read) this.all[i]!++
    for (const [id, at] of story.born) {
      const i = index.get(id)
      if (i !== undefined) this.born[i] = at
    }
    this.seek(0)
  }
  /** Goes on by so many seconds. */
  step(time: number) {
    const { heat } = this,
      less = Math.exp(-cools * time)
    for (let i = 0; i < heat.length; i++) heat[i]! *= less
    for (const f of this.flashes) f.left -= fades * time
    this.flashes = this.flashes.filter((f) => f.left > 0)
    if (!this.runs) return
    this.part = Math.min(1, this.part + time / this.story.long)
    this.happen(true)
    if (this.part === 1) this.runs = false
  }
  /** Whether something still goes out after the end. */
  get glows() {
    return this.flashes.length > 0 || this.heat.some((h) => h > 0.02)
  }
  seek(part: number) {
    // What lies before this moment is counted again, because nobody can take it back.
    if (part < this.part || !part) {
      this.seen = 0
      this.count.fill(0)
      this.heat.fill(0)
      this.flashes = []
    }
    this.part = Math.min(1, Math.max(0, part))
    this.happen(false)
  }
  /** Everything up to now happens. With `light`, it can be seen. */
  private happen(light: boolean) {
    const { events, count, all, level, there, born, part, heat } = this
    for (let e = events[this.seen]; e && e.at <= part; e = events[++this.seen]) {
      for (const i of e.read) count[i]!++
      if (!light) continue
      for (const i of [...e.read, ...e.wrote]) heat[i] = 1
      if (this.calm) continue
      this.wrote.push(...e.wrote)
      const own = e.read.slice(0, most)
      own.forEach((a, n) => own.slice(n + 1).forEach((b) => this.flashes.push({ a, b, left: 1 })))
    }
    for (let i = 0; i < count.length; i++) {
      there[i] = born[i]! <= part ? 1 : 0
      // One that is never used is as it always was.
      level[i] = all[i] ? Math.log1p(count[i]!) / Math.log1p(all[i]!) : part
    }
  }
}
