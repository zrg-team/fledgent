import { FileCheck } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import type { Made } from './useMade'

/** Opens what this session has made, beside it. */
export function MadeButton({ made }: { made?: Made }) {
  const { t } = useI18n()
  if (!made) return null
  const { count, open, toggle } = made
  const results = t('app.page_results')
  const label = open ? t('preview.close') : count ? `${results} (${count})` : results
  return (
    <button
      className="iconBtn"
      data-tip={label}
      aria-label={label}
      aria-expanded={open}
      onClick={toggle}
    >
      <FileCheck />
      {count > 0 && <em>{count > 99 ? '99+' : count}</em>}
    </button>
  )
}
