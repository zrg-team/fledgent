import { save, saved } from '../lib/saved'
import { names, paletteOf, schemeOf, type Pair, type Scheme } from './palette'
import { presets, systemPair, type Preset } from './presets'

export type Choice = Preset | 'system' | 'own'
export type Theme = {
  choice: Choice
  /** The user's own two colors, once there are any. They stay while another theme is on. */
  own?: Pair
  /** Terminals stay dark on a light theme, because most clients choose their colors for that. */
  darkTerminals: boolean
}

const key = 'ra_theme'
export const systemDark = matchMedia('(prefers-color-scheme: dark)')

/** Saved as choice_background_accent_terminals. A part that makes no sense gets its default. */
export function readTheme(): Theme {
  const [choice = '', base = '', accent = '', terminals] = (saved(key) ?? '').split('_')
  const hex = (x: string) => /^[0-9a-f]{6}$/.test(x)
  return {
    choice:
      choice === 'system' || choice === 'own' || Object.hasOwn(presets, choice)
        ? (choice as Choice)
        : 'graphite',
    own: hex(base) && hex(accent) ? { base: '#' + base, accent: '#' + accent } : undefined,
    darkTerminals: terminals === 'dark',
  }
}
export function writeTheme({ choice, own, darkTerminals }: Theme) {
  const colors = own ? [own.base.slice(1), own.accent.slice(1)] : ['', '']
  save(key, [choice, ...colors, darkTerminals ? 'dark' : 'same'].join('_'))
}

/** The preset that a choice stands for now. Nothing for the user's own colors. */
const presetOf = (choice: Choice): Preset | undefined =>
  choice === 'own'
    ? undefined
    : choice === 'system'
      ? systemPair[systemDark.matches ? 'dark' : 'light']
      : choice
export const pairOf = ({ choice, own }: Pick<Theme, 'choice' | 'own'>): Pair => {
  const preset = presetOf(choice)
  return preset ? presets[preset] : (own ?? presets.graphite)
}

/** What an element needs to show a theme, for itself and everything in it. */
export function lookOf(from: Pick<Theme, 'choice' | 'own'>): {
  scheme: Scheme
  style: Record<string, string>
} {
  const pair = pairOf(from)
  if (presetOf(from.choice) === 'graphite') return { scheme: 'dark', style: {} }
  const palette = paletteOf(pair)
  return {
    scheme: schemeOf(pair.base),
    style: Object.fromEntries(names.map((name) => ['--' + name, palette[name]])),
  }
}

/** Puts the theme on the page. Called once before the first picture, and after every change. */
export function paintTheme(theme: Theme) {
  const root = document.documentElement,
    { scheme, style } = lookOf(theme)
  root.dataset.scheme = scheme
  root.dataset.terminals = theme.darkTerminals ? 'dark' : 'same'
  for (const name of names)
    if (style['--' + name]) root.style.setProperty('--' + name, style['--' + name])
    else root.style.removeProperty('--' + name)
}
