import { en } from './locales/en'
import { vi } from './locales/vi'

/** The texts of every language. In the browser, catalogs.browser.ts takes the place of this file. */
export const catalogs = { en, vi }
export const loadLocale = async (_: keyof typeof catalogs): Promise<void> => {}
