import { meta as en } from './locales/en/meta'
import { meta as vi } from './locales/vi/meta'

/** To add a language, create locales/<code>/ and register it here, in `cues` and in both `catalogs`. */
export const languages = { en, vi }
export type Locale = keyof typeof languages
export const locales = Object.keys(languages) as Locale[]
export const fallback: Locale = 'en'

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(languages, value)
}

/** Pick the first supported language from a preference list such as navigator.languages. */
export function matchLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return fallback
}
