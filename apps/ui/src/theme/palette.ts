import { contrast, fromHex, readable, toHex, type Color } from './color'

/** A theme is made from two colors. Both look like #1b1e20. */
export type Pair = { base: string; accent: string }
export type Scheme = 'dark' | 'light'

/** The variables of theme.css that depend on the theme. The others only know dark and light. */
export const names = [
  ...(['bg', 'nav', 'surface', 'inset', 'shade', 'hover', 'edge', 'control', 'line', 'wire'] as const),
  ...(['ink', 'body', 'muted', 'placeholder'] as const),
  ...(['accent', 'accent-hi', 'on-accent', 'soft', 'selected', 'accent-edge'] as const),
  ...(['series2', 'series3'] as const),
]
export type Palette = Record<(typeof names)[number], string>

/**
 * How light everything is. Surfaces count from the background, the rest from black. The dark steps
 * are those of Graphite, which is written out in theme.css.
 */
const steps = {
  dark: {
    ...{ nav: 0.026, surface: 0.053, inset: 0.017, shade: 0.094, hover: 0.136 },
    ...{ edge: 0.161, control: 0.219, line: 0.283, soft: 0.102, selected: 0.173, accentEdge: 0.349 },
    ...{ wire: 0.631, ink: 0.971, body: 0.886, muted: 0.749, placeholder: 0.684 },
    ...{ onAccent: 0.259, series2: 0.638, series3: 0.561, plain: 0.44, high: 0.056, toward: 0.01 },
  },
  light: {
    ...{ nav: -0.014, surface: 0.03, inset: 0.012, shade: -0.026, hover: -0.05 },
    ...{ edge: -0.09, control: -0.17, line: -0.26, soft: -0.03, selected: -0.075, accentEdge: -0.24 },
    ...{ wire: 0.66, ink: 0.24, body: 0.36, muted: 0.49, placeholder: 0.54 },
    ...{ onAccent: 0.99, series2: 0.69, series3: 0.6, plain: 0.82, high: -0.07, toward: -0.01 },
  },
}
const between = (least: number, n: number, most: number) => Math.min(most, Math.max(least, n))

export const schemeOf = (base: string): Scheme => (fromHex(base).l < 0.6 ? 'dark' : 'light')

/**
 * All colors of a theme. Any two colors work: the background keeps its hue but stays dark or light
 * enough for text, and the accent becomes as light or dark as it takes to read it.
 */
export function paletteOf({ base, accent }: Pair): Palette {
  const scheme = schemeOf(base),
    dark = scheme === 'dark',
    s = steps[scheme]
  const from = fromHex(base),
    main = fromHex(accent)
  const ground: Color = {
    h: from.h,
    l: dark ? Math.min(from.l, 0.26) : Math.max(from.l, 0.94),
    c: Math.min(from.c, dark ? 0.07 : 0.035),
  }
  // Steps from pure black are too small to see.
  const start = dark ? Math.max(ground.l, 0.16) : ground.l
  const surface = (step: number) => toHex({ ...ground, l: start + step })
  // A gray has no hue of its own, and must not get one.
  const text = (l: number) => ({
    ...ground,
    l,
    c: ground.c < 0.002 ? 0 : Math.min(ground.c + 0.004, 0.014),
  })
  /** A weaker accent. `part` is how much of its strength is left. */
  const tint = (l: number, part: number, most: number) =>
    toHex({ ...main, l, c: Math.min(main.c * part, most) })
  const p = {
    bg: toHex(ground),
    nav: surface(s.nav),
    surface: surface(s.surface),
    inset: surface(s.inset),
    shade: surface(s.shade),
    hover: surface(s.hover),
    edge: surface(s.edge),
    control: surface(s.control),
    line: surface(s.line),
    soft: tint(start + s.soft, 0.27, 0.04),
    selected: tint(start + s.selected, 0.41, 0.06),
    'accent-edge': tint(start + s.accentEdge, 0.65, 0.1),
    wire: tint(s.wire, 0.33, 0.05),
    series2: tint(s.series2, 0.85, 0.13),
    // Next to a gray accent, only the lightness tells the parts of a chart apart.
    series3: toHex(text(main.c < 0.05 ? s.plain : s.series3)),
  }
  const under = [p.bg, p.nav, p.surface, p.inset, p.shade, p.hover, p.soft, p.selected]
  const strong = readable(main, under, 4.5, s.toward),
    { l } = fromHex(strong)
  const own = toHex({ ...main, l: s.onAccent, c: Math.min(main.c * 0.36, dark ? 0.05 : 0.01) })
  return {
    ...p,
    ink: readable(text(s.ink), under, 7, s.toward),
    body: readable(text(s.body), under, 7, s.toward),
    muted: readable(text(s.muted), under, 4.5, s.toward),
    placeholder: readable(text(s.placeholder), [p.inset, p.shade], 4.5, s.toward),
    accent: strong,
    'accent-hi': toHex({ ...main, l: between(0, l + s.high, 0.985), c: main.c * (dark ? 0.8 : 1) }),
    'on-accent': contrast(own, strong) >= 4.5 ? own : dark ? '#000000' : '#ffffff',
  }
}
