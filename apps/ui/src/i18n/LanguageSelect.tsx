import { isLocale, languages, locales } from '@fledgent/i18n'
import { useI18n } from './I18nProvider'

export function LanguageSelect() {
  const { t, locale, setLocale } = useI18n()
  return (
    <select
      aria-label={t('common.language')}
      value={locale}
      onChange={(e) => {
        if (isLocale(e.target.value)) setLocale(e.target.value)
      }}
    >
      {locales.map((l) => (
        <option key={l} value={l} lang={languages[l].tag}>
          {languages[l].name}
        </option>
      ))}
    </select>
  )
}
