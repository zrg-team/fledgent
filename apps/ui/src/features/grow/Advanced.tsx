import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** Buttons for what the agent already does by itself. They stay closed until somebody wants them. */
export function Advanced({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  return (
    <details className="growAdvanced">
      <summary>
        {t('grow.advanced')}
        <ChevronDown size={14} />
      </summary>
      <div>{children}</div>
    </details>
  )
}
