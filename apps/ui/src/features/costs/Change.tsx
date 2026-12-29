import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** How much more or less it was than in the time before. */
export function Change({ by, days }: { by: number; days: number }) {
  const { t, fmt } = useI18n()
  const Icon = by > 0 ? ArrowUpRight : by < 0 ? ArrowDownRight : ArrowRight
  return (
    <span className="change">
      <Icon />
      <b>
        {t(by > 0 ? 'costs.up' : by < 0 ? 'costs.down' : 'costs.unchanged', {
          percent: fmt.percent(Math.abs(by)),
        })}
      </b>{' '}
      {t('costs.versus', { count: days })}
    </span>
  )
}
