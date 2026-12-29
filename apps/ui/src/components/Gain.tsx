import { useI18n } from '../i18n/I18nProvider'

/** The change in percentage points between two shares. */
export function Gain({ from, to }: { from: number; to: number }) {
  const { t } = useI18n()
  const count = Math.round(to * 100) - Math.round(from * 100)
  return count ? t('grown.points', { sign: count > 0 ? '+' : '', count }) : t('grown.noGain')
}
