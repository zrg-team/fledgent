import { isLocale, type Locale } from '@fledgent/i18n'
import { save, saved } from '../lib/saved'

const key = 'ra_locale'

/** The language the user chose. Without one, the language of the system applies. */
export function savedLocale(): Locale | undefined {
  const value = saved(key)
  return isLocale(value) ? value : undefined
}
export const saveLocale = (locale: Locale) => save(key, locale)
