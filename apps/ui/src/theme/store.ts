import { useSyncExternalStore } from 'react'
import { save, saved } from '../lib/saved'
import { dressWindow, native } from '../services/api'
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
const systemDark = matchMedia('(prefers-color-scheme: dark)')

/** Saved as choice_background_accent_terminals. A part that makes no sense gets its default. */
function read(): Theme {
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
function write({ choice, own, darkTerminals }: Theme) {
  const colors = own ? [own.base.slice(1), own.accent.slice(1)] : ['', '']
  save(key, [choice, ...colors, darkTerminals ? 'dark' : 'same'].join('_'))
}

let theme = read()
const listeners = new Set<() => void>()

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
export function showTheme() {
  const root = document.documentElement,
    { scheme, style } = lookOf(theme)
  root.dataset.scheme = scheme
  root.dataset.terminals = theme.darkTerminals ? 'dark' : 'same'
  for (const name of names)
    if (style['--' + name]) root.style.setProperty('--' + name, style['--' + name])
    else root.style.removeProperty('--' + name)
  listeners.forEach((tell) => tell())
  if (native) tellWindow()
}
/**
 * The window also decides which system theme this page sees, so it must not keep one of its own when the
 * system is to decide. Then it learns the colors of both. It knows those of Graphite, like theme.css.
 */
function tellWindow() {
  const system = theme.choice === 'system'
  const looks = system ? Object.values(systemPair).map((choice) => lookOf({ choice })) : [lookOf(theme)]
  const colors = looks.map(({ scheme, style }) => [scheme, { nav: style['--nav'], bg: style['--bg'] }])
  // A window from an earlier build does not know the request.
  dressWindow({ theme: system ? null : looks[0].scheme, ...Object.fromEntries(colors) }).catch(() => {})
}
systemDark.addEventListener('change', () => {
  if (theme.choice !== 'system') return
  theme = { ...theme }
  showTheme()
})
export function setTheme(change: Partial<Theme>) {
  theme = { ...theme, ...change }
  write(theme)
  showTheme()
}

/** `tell` is called after the colors have changed. The answer ends that. */
export function onTheme(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export const useTheme = () => useSyncExternalStore(onTheme, () => theme)
