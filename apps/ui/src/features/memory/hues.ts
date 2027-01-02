import { clientFacts, type Client, type MemoryKind } from '@fledgent/contracts'
import { fromHex } from '../../theme/color'
import type { Scheme } from '../../theme/palette'

/** Hues in degrees. Each one is far away from those before it. */
const free = [255, 30, 150, 310, 85, 200, 350, 120, 280, 55, 175, 330]
/** Two hues that are nearer than this look alike. */
const alike = 28
/** A place with so many memories is large enough to choose before the others. */
const large = 10

/** The same hue for a kind everywhere. */
export const kindHues: Record<MemoryKind, number> = {
  user: 350,
  feedback: 160,
  project: 255,
  reference: 75,
  session: 310,
}

/** The hue of a color like #1b1e20. A gray has none. */
function hueOf(hex: string) {
  const { c, h } = fromHex(hex)
  return c < 0.03 ? undefined : (h * 180) / Math.PI
}
/** What counts in all projects has the hue of the theme, and an agent that of its logo. */
export const accentHue = () =>
  hueOf(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()) ?? 165
export const clientHue = (client: Client) =>
  hueOf(clientFacts[client].color[document.documentElement.dataset.scheme as Scheme]) ?? 0

/** The hue of each circle, by the memory that it is known by. */
const circles = new Map<string, number>()
/** No more circles than these have a color of their own. Nobody could tell them apart. */
export const mostCircles = 8
/**
 * A hue for each circle of memories that are used together. `known` are its members, the most used one
 * first. A circle keeps its color as long as most of them stay, also when it gets larger or smaller.
 */
export function circleHues(known: readonly (readonly string[])[]) {
  const taken = new Set<number>()
  const hues = known.map((ids) => {
    const count = new Map<number, number>()
    for (const id of ids) {
      const hue = circles.get(id)
      if (hue !== undefined && !taken.has(hue)) count.set(hue, (count.get(hue) ?? 0) + 1)
    }
    const old = [...count].sort((a, b) => b[1] - a[1])[0]
    if (!old || old[1] * 2 < ids.length) return
    taken.add(old[0])
    return old[0]
  })
  return hues.map((old, n) => {
    const hue = old ?? free.find((h) => !taken.has(h)) ?? free[0]!
    taken.add(hue)
    for (const id of known[n]!) circles.set(id, hue)
    return hue
  })
}

const between = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180)

/**
 * A hue for each project. One whose figure has a color gets that. The others take what is free, in the
 * order of their IDs, so that nothing changes its color only because a memory was added.
 */
export function placeHues(count: ReadonlyMap<string, number>, figures: ReadonlyMap<string, string>) {
  const hues = new Map<string, number>()
  for (const id of count.keys()) {
    const own = hueOf(figures.get(id) ?? '#000000')
    if (own !== undefined) hues.set(id, own)
  }
  const small = (id: string) => +(count.get(id)! < large)
  const rest = [...count.keys()]
    .filter((id) => !hues.has(id))
    .sort((a, b) => small(a) - small(b) || (a < b ? -1 : 1))
  for (const id of rest) {
    const taken = [...hues.values()],
      room = (hue: number) => Math.min(180, ...taken.map((other) => between(hue, other)))
    const next =
      free.find((hue) => room(hue) >= alike) ?? [...free].sort((a, b) => room(b) - room(a))[0]!
    hues.set(id, next)
  }
  return hues
}
