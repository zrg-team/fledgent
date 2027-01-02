import { toHex } from '../../theme/color'
import type { Scheme } from '../../theme/palette'
import { kin } from './kin'
import type { Ink } from './board'
import { degrees, type Wire } from './physics'

/** A dot without a line is pale. The more lines it has, the stronger and clearer is its color. */
const strength = {
  dark: { pale: { l: 0.6, c: 0.045 }, full: { l: 0.79, c: 0.145 } },
  light: { pale: { l: 0.7, c: 0.05 }, full: { l: 0.54, c: 0.15 } },
}
/** With so many lines, a color is as strong as it gets. */
const many = 9
/** The colors of one hub go this far to both sides of its own hue, in degrees. */
const spread = 34
/** With fewer dots than this, they stay nearer to it. */
const crowd = 40
/** Two dots with almost the same color get the same one, so that they are drawn at once. */
const tones = 10

const mix = (a: number, b: number, part: number) => a + (b - a) * part

/** A color of a hub. `tone` goes from -1 to 1, and `part` from pale to full. */
export function ink(hue: number, scheme: Scheme, tone = 0, part = 1) {
  const { pale, full } = strength[scheme]
  return toHex({
    l: mix(pale.l, full.l, part),
    c: mix(pale.c, full.c, part),
    h: ((hue + tone * spread) * Math.PI) / 180,
  })
}

/**
 * The colors of a map. All dots of a hub are of one family, and those that are closely linked have
 * almost the same color. `on` are the hubs on which a dot hangs, and `hues` those of the hubs.
 */
export function inksOf(
  hues: readonly number[],
  on: readonly (readonly number[])[],
  wires: readonly Wire[],
  scheme: Scheme,
  /** From 0 to 1, how strong the color of a dot is. Without it, its lines decide. */
  worth?: (i: number) => number | undefined,
) {
  const groups = on.map(String),
    size = new Map<string, number>()
  for (const g of groups) size.set(g, (size.get(g) ?? 0) + 1)
  const place = kin(on.length, wires, (i) => groups[i]!),
    lines = degrees(on.length, wires)
  const toneOf = (i: number, at = place[i]!) =>
    at < 0
      ? 0
      : ((Math.round(at * tones) / tones) * 2 - 1) *
        Math.min(1, Math.sqrt(size.get(groups[i]!)! / crowd))
  const hubs = hues.map((hue) => ink(hue, scheme))
  return {
    hubs,
    dots: on.map((own, i) => {
      const much = worth?.(i) ?? Math.sqrt(Math.min(1, lines[i]! / many)),
        part = Math.round(much * 4) / 4
      return own.map((h) => ink(hues[h]!, scheme, toneOf(i), part))
    }),
    lines: wires.map(([a, b]): Ink => {
      const [from, to] = [on[a]![0]!, on[b]![0]!]
      if (from !== to) return [hubs[from]!, hubs[to]!]
      return ink(hues[from]!, scheme, toneOf(a, (place[a]! + place[b]!) / 2))
    }),
  }
}
