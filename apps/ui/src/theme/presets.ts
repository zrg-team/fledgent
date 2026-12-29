import type { Pair } from './palette'

/**
 * To add a theme, add its two colors here and its name to `theme` in every language. The dark ones
 * come first. Graphite is the theme of theme.css, and its two colors only start one of your own.
 */
export const presets = {
  graphite: { base: '#101213', accent: '#79e2c1' },
  midnight: { base: '#0f1526', accent: '#8fb6ff' },
  ember: { base: '#181210', accent: '#ffb07c' },
  plum: { base: '#19121f', accent: '#d3aaff' },
  forest: { base: '#101811', accent: '#a9d978' },
  black: { base: '#000000', accent: '#e4e7ea' },
  paper: { base: '#f6f7f7', accent: '#0f7a64' },
  sand: { base: '#faf4e8', accent: '#a04e14' },
  sky: { base: '#f2f6fd', accent: '#2460cf' },
  blossom: { base: '#fdf3f6', accent: '#b43a72' },
} satisfies Record<string, Pair>
export type Preset = keyof typeof presets
export const presetIds = Object.keys(presets) as Preset[]

/** The themes for a dark and a light system. */
export const systemPair = { dark: 'graphite', light: 'paper' } as const
