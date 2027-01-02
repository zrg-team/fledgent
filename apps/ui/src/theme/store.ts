import { useSyncExternalStore } from 'react'
import { dressWindow, native } from '../services/api'
import { lookOf, paintTheme, readTheme, systemDark, writeTheme, type Theme } from './appearance'
import { systemPair } from './presets'

export { lookOf, pairOf, type Choice, type Theme } from './appearance'

let theme = readTheme()
const listeners = new Set<() => void>()

export function showTheme() {
  paintTheme(theme)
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
  writeTheme(theme)
  showTheme()
}

/** `tell` is called after the colors have changed. The answer ends that. */
export function onTheme(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export const useTheme = () => useSyncExternalStore(onTheme, () => theme)
