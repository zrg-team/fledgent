import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  createFormat,
  createTranslator,
  languages,
  loadLocale,
  matchLocale,
  type Format,
  type Locale,
  type Translator,
} from '@fledgent/i18n'
import { orAnew } from '../lib/part'
import { savedLocale, saveLocale } from './storage'

type I18n = { locale: Locale; setLocale: (locale: Locale) => void; t: Translator; fmt: Format }
const I18nContext = createContext<I18n | null>(null)

const first = savedLocale() ?? matchLocale(navigator.languages)
/** The texts of the first picture. */
export const firstTexts = () => loadLocale(first)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(first)
  const value = useMemo(() => {
    const t = createTranslator(locale)
    return {
      locale,
      t,
      fmt: createFormat(locale, t),
      setLocale(next: Locale) {
        saveLocale(next)
        void loadLocale(next)
          .catch(orAnew)
          .then(() => setLocale(next))
      },
    }
  }, [locale])
  useEffect(() => {
    document.documentElement.lang = languages[locale].tag
  }, [locale])
  return <I18nContext value={value}>{children}</I18nContext>
}

/** Texts (`t`), dates and numbers (`fmt`) in the language the user chose. */
export function useI18n() {
  const value = useContext(I18nContext)
  if (!value) throw Error('useI18n needs an I18nProvider')
  return value
}
