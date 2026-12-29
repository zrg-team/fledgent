import type { catalogs as all } from './catalogs'

/** The page only holds the texts of the language it is shown in, as far as they are loaded. */
export const catalogs: Partial<typeof all> = {}
const parts = {
  en: async () => void (catalogs.en = (await import('./locales/en')).en),
  vi: async () => void (catalogs.vi = (await import('./locales/vi')).vi),
}
/** Has to be done before a language is used. */
export async function loadLocale(locale: keyof typeof all) {
  if (!catalogs[locale]) await parts[locale]()
}
