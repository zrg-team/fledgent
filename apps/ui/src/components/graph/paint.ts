import { between, type View } from '../canvas/camera'
import type { Dot, Ink } from './board'
import { glow, type Look } from './look'
import type { Spot, Wire } from './physics'
import type { Flash } from './replay'

/** Everything that can be seen at one moment. The lists have one entry for each hub and then each dot. */
export type Scene = {
  width: number
  height: number
  /** Pixels of the screen for each pixel of the page. */
  sharp: number
  view: View
  /** How many hubs there are, which of them is in the middle or -1, and the dots without the hubs. */
  hubs: number
  root: number
  dots: readonly Pick<Dot, 'on' | 'colors' | 'fresh' | 'circle'>[]
  /** The colors of the hubs, and those of the lines. */
  colors: readonly string[]
  inks: readonly Ink[]
  /** Where the dots are on the map, and how large. */
  x: Float64Array
  y: Float64Array
  radius: Float64Array
  /** From 0 to 1: how clear a dot is, how large, and how clear its name is. */
  shade: Float32Array
  size: Float32Array
  named: Float32Array
  /** On which side of its dot a name is. */
  side: Int8Array
  names: readonly Label[]
  pinned: (i: number) => boolean
  wires: readonly Wire[]
  /** The one that is pointed at or open, or -1. The lines around it stand out. */
  active: number
  chosen: number
  focused: number
  /** Dots that have just gone, while they get smaller. */
  gone: readonly { x: number; y: number; radius: number; colors: readonly string[]; left: number }[]
  /** Around dots that have just arrived. `part` goes from 0 to 1. */
  rings: readonly { i: number; part: number }[]
  /** Seconds, for what runs along the lines. Without it, nothing does. */
  time?: number
  /** From 0 to 1, how much each line holds, and the colors of the circles, see `Picture`. */
  holds?: readonly number[]
  circles?: readonly string[]
  /** From 0 to 1, how warm each dot is from being used just now, and the lights between them. */
  heat?: Float32Array
  flashes?: readonly Flash[]
}
/** A name as it is drawn: cut to the longest width, with its size in pixels. */
export type Label = { text: string; width: number; level: number }

/** From the best connected ones to the others. */
export const levels = [
  { font: '640 13.5px', height: 19 },
  { font: '590 12.5px', height: 18 },
  { font: '520 11.5px', height: 17 },
] as const
const longest = 200
/** The names of the hubs, as in the styles. */
export const hubFont = '600 12px'
const round = 2 * Math.PI
/** So many steps from clear to faded are enough for the eye, and each is drawn at once. */
const shades = 5
/** How thick lines are that hold a little, more and very much. */
const thick = [0.7, 1.35, 2.5]
/** A line between two hubs changes its color in so many steps. */
const parts = 5

/** How large a dot is on the screen. It grows less than the map does, so it is never tiny or huge. */
export const sizeAt = (radius: number, zoom: number) => Math.max(2.2, radius * zoom ** 0.62)
/** The same for hubs, which have a picture that has to stay clear. */
export const scaleOf = (zoom: number) => between(0.7, zoom ** 0.62, 1.12)
/** Where the middle of a name is, seen from the middle of its dot. */
export function besides(side: number, radius: number, { width, level }: Label): Spot {
  const high = radius + levels[level]!.height / 2 + 1,
    wide = radius + width / 2 + 5
  return [
    { x: 0, y: high },
    { x: 0, y: -high },
    { x: wide, y: 0 },
    { x: -wide, y: 0 },
  ][side]!
}

/** What has the same color is drawn at once, which is much faster. Only another picture changes this. */
type Order = {
  dots: Scene['dots']
  inks: Scene['inks']
  /** The dots of each color, by their numbers without the hubs. Those with several colors are apart. */
  plain: readonly (readonly [string, readonly number[]])[]
  shared: readonly number[]
  /** The lines from the dots to each hub, those of each color, and those from one hub to another. */
  arms: readonly (readonly [number, readonly Wire[]])[]
  lines: readonly (readonly [string, readonly Wire[], number])[]
  bridges: readonly (readonly [readonly [string, string], readonly Wire[], number])[]
}
/** How much a line holds, as one of the three. */
const grade = (hold: number | undefined) =>
  hold === undefined ? -1 : hold > 0.66 ? 2 : hold > 0.36 ? 1 : 0

/** Draws a map of dots and lines. Everything is one picture, so hundreds of them move smoothly. */
export class Painter {
  private readonly ctx: CanvasRenderingContext2D
  private readonly labels = new Map<string, Label>()
  private readonly glows = new Map<string, HTMLCanvasElement>()
  private readonly mixed = new Map<string, readonly string[]>()
  private known?: Order

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private look: Look,
  ) {
    this.ctx = canvas.getContext('2d')!
  }
  /** After another theme was chosen. */
  wear(look: Look) {
    this.look = look
    this.labels.clear()
    this.glows.clear()
    this.mixed.clear()
  }
  private order({ dots, inks, wires, hubs, holds, circles }: Scene): Order {
    if (this.known?.dots === dots && this.known.inks === inks) return this.known
    const plain = new Map<string, number[]>(),
      arms = new Map<number, Wire[]>(),
      lines = new Map<string, readonly [string, Wire[], number]>(),
      bridges = new Map<string, readonly [readonly [string, string], Wire[], number]>()
    const add = <Key, Item>(all: Map<Key, Item[]>, key: Key, item: Item) => {
      const own = all.get(key)
      if (own) own.push(item)
      else all.set(key, [item])
    }
    dots.forEach(({ on, colors }, i) => {
      if (colors.length === 1) add(plain, colors[0]!, i)
      if (!circles) for (const h of on) add(arms, h, [i + hubs, h])
    })
    wires.forEach((wire, n) => {
      const ink = inks[n]!,
        much = grade(holds?.[n]),
        key = String(ink) + much
      if (typeof ink === 'string') {
        const own = lines.get(key) ?? [ink, [], much]
        own[1].push(wire)
        lines.set(key, own)
        return
      }
      const own = bridges.get(key) ?? [ink, [], much]
      own[1].push(wire)
      bridges.set(key, own)
    })
    return (this.known = {
      ...{ dots, inks },
      plain: [...plain],
      shared: dots.flatMap(({ colors }, i) => (colors.length > 1 ? [i] : [])),
      arms: [...arms],
      // The strong ones lie above the others.
      lines: [...lines.values()].sort((a, b) => a[2] - b[2]),
      bridges: [...bridges.values()],
    })
  }
  private glow(color: string) {
    const known = this.glows.get(color) ?? glow(color)
    this.glows.set(color, known)
    return known
  }
  /** The colors on the way from one to the other. Both look like #1b1e20. */
  private between([from, to]: readonly [string, string]) {
    const key = from + to,
      known = this.mixed.get(key)
    if (known) return known
    const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
    const all = Array.from({ length: parts }, (_, n) => {
      const part = (n + 0.5) / parts
      const mix = [1, 3, 5].map((i) => channel(from, i) * (1 - part) + channel(to, i) * part)
      return `rgb(${mix.map(Math.round).join(' ')})`
    })
    this.mixed.set(key, all)
    return all
  }

  label(name: string, level: number): Label {
    const key = level + name,
      known = this.labels.get(key)
    if (known) return known
    const { ctx } = this
    ctx.font = levels[level]!.font + ' ' + this.look.font
    const wide = (text: string) => ctx.measureText(text).width
    let text = name
    if (wide(text) > longest) {
      let low = 1,
        high = name.length
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (wide(name.slice(0, middle).trimEnd() + '…') > longest) high = middle - 1
        else low = middle
      }
      text = name.slice(0, low).trimEnd() + '…'
    }
    const label = { text, width: wide(text), level }
    this.labels.set(key, label)
    return label
  }

  /** How wide a text is. */
  width(text: string, font: string) {
    this.ctx.font = font + ' ' + this.look.font
    return this.ctx.measureText(text).width
  }

  draw(scene: Scene) {
    const { canvas, ctx } = this,
      { width, height, sharp, view } = scene
    const w = Math.round(width * sharp),
      h = Math.round(height * sharp)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const { x, y } = scene,
      level = Uint8Array.from(scene.shade, (clear) => Math.round(clear * shades)),
      at = {
        x: Float64Array.from(x, (n) => n * view.zoom + view.x),
        y: Float64Array.from(y, (n) => n * view.zoom + view.y),
        level,
        least: Math.max(1, Math.min(...level)),
      }
    this.clouds(scene, at)
    this.arms(scene, at)
    this.lines(scene, at)
    this.dots(scene, at)
    this.names(scene, at)
    ctx.globalAlpha = 1
  }

  /** A soft light in the color of each hub or circle, behind all that belongs to it. */
  private clouds({ hubs, colors, dots, shade, view, circles }: Scene, at: Places) {
    const { ctx } = this
    const all = Array.from({ length: circles?.length ?? hubs }, () => ({
      n: 0,
      x: 0,
      y: 0,
      xx: 0,
      yy: 0,
    }))
    dots.forEach(({ on, circle }, i) => {
      const own = all[(circles ? circle : on[0]) ?? -1]
      if (!own) return
      const x = at.x[i + hubs]!,
        y = at.y[i + hubs]!
      own.n++
      own.x += x
      own.y += y
      own.xx += x * x
      own.yy += y * y
    })
    all.forEach(({ n, x, y, xx, yy }, h) => {
      if (n < 3) return
      const [mx, my] = [x / n, y / n],
        reach = (sum: number, middle: number) =>
          2.7 * Math.sqrt(Math.max(0, sum / n - middle * middle)) + 60 * view.zoom
      const [w, high] = [reach(xx, mx), reach(yy, my)]
      ctx.globalAlpha = circles ? 0.3 * shade[0]! : 0.24 * shade[h]!
      ctx.drawImage(this.glow((circles ?? colors)[h]!), mx - w, my - high, 2 * w, 2 * high)
    })
  }

  /**
   * Strokes lines in one color. Those that are equally clear are drawn at once. It leaves out those of
   * the dot that stands out, or with `own` all others. `part` is one piece of each line, of so many.
   */
  private stroke(
    lines: readonly Wire[],
    { active }: Scene,
    { x, y, level, least }: Places,
    {
      clear,
      own = false,
      part = 0,
      of = 1,
    }: { clear: number; own?: boolean; part?: number; of?: number },
  ) {
    const { ctx } = this
    for (let layer = least; layer <= shades; layer++) {
      let some = false
      for (const [a, b] of lines) {
        if (Math.min(level[a]!, level[b]!) !== layer || (a === active || b === active) !== own) continue
        if (!some) ctx.beginPath()
        some = true
        const dx = (x[b]! - x[a]!) / of,
          dy = (y[b]! - y[a]!) / of
        ctx.moveTo(x[a]! + dx * part, y[a]! + dy * part)
        ctx.lineTo(x[a]! + dx * (part + 1), y[a]! + dy * (part + 1))
      }
      if (!some) continue
      ctx.globalAlpha = (clear * layer) / shades
      ctx.stroke()
    }
  }

  /** From each dot to its hubs, and from there to the hub in the middle. They stay in the background. */
  private arms(scene: Scene, at: Places) {
    const { ctx, look } = this,
      { hubs, root, dots, colors, shade, active } = scene
    ctx.lineWidth = 1.5
    for (let h = 0; root >= 0 && h < hubs; h++) {
      if (h === root) continue
      const color = ctx.createLinearGradient(at.x[root]!, at.y[root]!, at.x[h]!, at.y[h]!)
      color.addColorStop(0, look.wire)
      color.addColorStop(1, colors[h]!)
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.55 * Math.min(shade[h]!, shade[root]!)
      ctx.beginPath()
      ctx.moveTo(at.x[h]!, at.y[h]!)
      ctx.lineTo(at.x[root]!, at.y[root]!)
      ctx.stroke()
    }
    // Many of them are as clear together as a few.
    const clear = between(0.09, 0.26 - dots.length / 2400, 0.26)
    for (const [hub, lines] of this.order(scene).arms) {
      ctx.strokeStyle = colors[hub]!
      ctx.lineWidth = 1
      this.stroke(lines, scene, at, { clear })
      if (active < 0) continue
      ctx.lineWidth = 1.2
      this.stroke(lines, scene, at, { clear: 0.55, own: true })
    }
  }

  private lines(scene: Scene, at: Places) {
    const { ctx, look } = this,
      { wires, shade, active, view, dots, hubs, time } = scene,
      { lines, bridges } = this.order(scene)
    ctx.lineCap = 'round'
    const usual = Math.min(1.5, 0.8 + 0.4 * view.zoom)
    // Many lines are the background of their dots.
    const clear = Math.max(0.24, 0.66 - wires.length / 1700)
    /** A line that holds more is thicker and clearer. */
    const wear = (much: number) => {
      ctx.lineWidth = much < 0 ? usual : thick[much]! * Math.min(1.25, 0.55 + 0.55 * view.zoom)
      return much < 0 ? clear : [0.2, 0.42, 0.8][much]!
    }
    for (const [color, own, much] of lines) {
      ctx.strokeStyle = color
      this.stroke(own, scene, at, { clear: wear(much) })
    }
    for (const [ends, own, much] of bridges) {
      const clear = wear(much) * (much < 0 ? 1 : 0.7)
      this.between(ends).forEach((color, part) => {
        ctx.strokeStyle = color
        this.stroke(own, scene, at, { clear, part, of: parts })
      })
    }
    this.flash(scene, at)
    if (active < 0) return
    for (const [a, b] of wires) {
      if (a !== active && b !== active) continue
      const [x, y, u, v] = [at.x[a]!, at.y[a]!, at.x[b]!, at.y[b]!],
        far = Math.hypot(u - x, v - y)
      const color = ctx.createLinearGradient(x, y, u, v)
      color.addColorStop(0, dots[a - hubs]!.colors[0] ?? look.wire)
      color.addColorStop(1, dots[b - hubs]!.colors[0] ?? look.wire)
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.9 * Math.min(shade[a]!, shade[b]!)
      // Like a rubber band: the longer, the thinner.
      ctx.lineWidth = Math.min(2.6, Math.max(1.1, 2.4 * Math.sqrt((90 * view.zoom) / (far || 1))))
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.stroke()
      if (time === undefined || far < 24) continue
      // A spark runs from the memory that names another one to that one.
      const way = (((time * 95) / far + (a * 7 + b * 3) * 0.137) % 1) * 1.15 - 0.075
      if (way < 0 || way > 1) continue
      ctx.globalAlpha = Math.sin(way * Math.PI)
      ctx.fillStyle = look.ink
      ctx.beginPath()
      ctx.arc(x + (u - x) * way, y + (v - y) * way, 2.2, 0, round)
      ctx.fill()
    }
  }

  /** A light runs between dots that were used at once, and goes out. */
  private flash({ flashes = [], shade }: Scene, { x, y }: Places) {
    const { ctx, look } = this
    ctx.strokeStyle = look.ink
    for (const { a, b, left } of flashes) {
      ctx.globalAlpha = 0.5 * left * left * Math.min(shade[a]!, shade[b]!)
      ctx.lineWidth = 0.6 + 1.9 * left
      ctx.beginPath()
      ctx.moveTo(x[a]!, y[a]!)
      ctx.lineTo(x[b]!, y[b]!)
      ctx.stroke()
    }
  }

  private dots(scene: Scene, at: Places) {
    const { ctx, look } = this,
      { hubs, dots, shade, size, radius, view, gone, pinned, active, chosen, focused, rings } = scene
    const { colors } = scene
    const count = radius.length,
      large = Float64Array.from(
        radius,
        (r, i) => (i < hubs ? r * scaleOf(view.zoom) : sizeAt(r, view.zoom)) * size[i]!,
      )
    // The light of those with many lines, or below the pointer.
    for (let i = hubs; i < count; i++) {
      const warm = scene.heat?.[i] ?? 0,
        strong = i === active ? 1 : Math.max(Math.min(0.55, (radius[i]! - 7) / 9), 1.7 * warm)
      if (strong <= 0.02 || shade[i]! < 0.3) continue
      const far = large[i]! * (i === active ? 4.4 : 3.6) + 16 * warm
      ctx.globalAlpha = Math.min(1, strong * shade[i]! * 0.5)
      const { on, circle } = dots[i - hubs]!,
        light = this.glow(
          (scene.circles ? scene.circles[circle ?? -1] : colors[on[0] ?? -1]) ?? look.accent,
        )
      ctx.drawImage(light, at.x[i]! - far, at.y[i]! - far, 2 * far, 2 * far)
    }
    const { plain, shared } = this.order(scene)
    /** Fills circles in one color, and those that are fully clear at once. */
    const fill = (
      own: readonly number[],
      clear: number,
      more: number,
      counts?: (n: number) => boolean,
    ) => {
      let some = false
      for (const n of own) {
        const i = n + hubs
        if (at.level[i] !== shades || large[i]! < 0.3 || counts?.(n) === false) continue
        if (!some) ctx.beginPath()
        some = true
        circle(ctx, at.x[i]!, at.y[i]!, large[i]! + more)
      }
      ctx.globalAlpha = clear
      if (some) ctx.fill()
      if (at.least === shades) return
      for (const n of own) {
        const i = n + hubs
        if (at.level[i] === shades || shade[i]! < 0.01 || large[i]! < 0.3 || counts?.(n) === false)
          continue
        ctx.globalAlpha = clear * shade[i]!
        ctx.beginPath()
        circle(ctx, at.x[i]!, at.y[i]!, large[i]! + more)
        ctx.fill()
      }
    }
    const fresh = (n: number) => !!dots[n]!.fresh
    for (const [color, own] of plain) {
      ctx.fillStyle = color
      fill(own, 0.28, 4.5, fresh)
    }
    for (const n of shared) {
      ctx.fillStyle = dots[n]!.colors[0]!
      fill([n], 0.28, 4.5, fresh)
    }
    // A line ends a little before the dot.
    ctx.globalAlpha = 1
    ctx.fillStyle = look.ground
    ctx.beginPath()
    for (let i = hubs; i < count; i++)
      if (large[i]! > 0.3) circle(ctx, at.x[i]!, at.y[i]!, large[i]! + 1.6)
    ctx.fill()
    const dot = (colors: readonly string[], shade: number, x: number, y: number, r: number) => {
      if (shade < 0.01 || r < 0.3) return
      ctx.globalAlpha = shade
      colors.forEach((color, n) => {
        const from = -Math.PI / 2 + (n / colors.length) * round
        ctx.fillStyle = color
        ctx.beginPath()
        if (colors.length > 1) ctx.moveTo(x, y)
        ctx.arc(x, y, r, from, from + round / colors.length)
        ctx.fill()
      })
    }
    for (const [color, own] of plain) {
      ctx.fillStyle = color
      fill(own, 1, 0)
    }
    for (const n of shared) {
      const i = n + hubs
      dot(dots[n]!.colors, shade[i]!, at.x[i]!, at.y[i]!, large[i]!)
    }
    for (const g of gone)
      dot(
        g.colors,
        g.left,
        g.x * view.zoom + view.x,
        g.y * view.zoom + view.y,
        sizeAt(g.radius, view.zoom) * g.left,
      )
    // A nail holds what somebody has put somewhere.
    ctx.fillStyle = look.ground
    for (let i = hubs; i < count; i++) {
      if (!pinned(i)) continue
      ctx.globalAlpha = shade[i]!
      ctx.beginPath()
      circle(ctx, at.x[i]!, at.y[i]!, Math.max(1.3, large[i]! * 0.3))
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = look.accent
    ctx.lineWidth = 2
    for (const i of new Set([chosen, focused])) {
      if (i < hubs) continue
      ctx.beginPath()
      circle(ctx, at.x[i]!, at.y[i]!, large[i]! + 4.5)
      ctx.stroke()
    }
    for (const { i, part } of rings) {
      ctx.globalAlpha = (1 - part) ** 2
      ctx.beginPath()
      circle(ctx, at.x[i]!, at.y[i]!, large[i]! + 5 + part * 44)
      ctx.stroke()
    }
  }

  private names({ names, named, side, radius, size, view, active, hubs }: Scene, at: Places) {
    const { ctx, look } = this
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = look.ground
    ctx.lineWidth = 4
    // The names of the best connected ones lie above the others.
    for (let n = levels.length - 1; n >= 0; n--) {
      ctx.font = levels[n]!.font + ' ' + look.font
      for (let i = hubs; i < named.length; i++) {
        const clear = named[i]!,
          label = names[i]!
        if (clear < 0.02 || label.level !== n) continue
        const by = besides(side[i]!, sizeAt(radius[i]!, view.zoom) * size[i]!, label),
          x = at.x[i]! + by.x,
          y = at.y[i]! + by.y
        ctx.globalAlpha = clear * 0.86
        ctx.strokeText(label.text, x, y)
        ctx.globalAlpha = clear
        ctx.fillStyle = i === active || n === 0 ? look.ink : look.body
        ctx.fillText(label.text, x, y)
      }
    }
  }
}
/** Where everything is on the screen, how clear it is in steps, and the lowest one that there is. */
type Places = { x: Float64Array; y: Float64Array; level: Uint8Array; least: number }

function circle(path: CanvasPath, x: number, y: number, r: number) {
  path.moveTo(x + r, y)
  path.arc(x, y, r, 0, round)
}
