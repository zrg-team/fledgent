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
