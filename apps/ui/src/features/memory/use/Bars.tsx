import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { dayOf } from '../../../lib/dates'
import type { Calendar } from './model'

/** The name of a bar: when it begins. */
export function useBarName({ each }: Pick<Calendar, 'each'>) {
  const { t, fmt } = useI18n()
  return (from: number) => {
    if (each === 'hours') return fmt.time(from)
    const day = fmt.day(dayOf(from))
    return each === 'week' ? t('memoryUse.weekOf', { day }) : day
  }
}

/** One bar for each part of the time. Those up to `done` have already been. */
export function Bars({
  of,
  done = Infinity,
  name = '',
  children,
}: {
  of: Calendar
  done?: number
  name?: string
  children?: ReactNode
}) {
  const { t } = useI18n(),
    nameOf = useBarName(of)
  // A day with very many would make all others look empty.
  const top = Math.sqrt(Math.max(1, ...of.bars.map((b) => b.count)))
  return (
    <div className={'useBars ' + name}>
      {of.bars.map(({ from, count }, n) => (
        <span
          key={from}
          data-tip={`${nameOf(from)} · ${t('memoryUse.opened', { count })}`}
          data-done={n <= done || undefined}
          data-none={!count || undefined}
        >
          <i style={{ height: `${(100 * Math.sqrt(count)) / top}%` }} />
        </span>
      ))}
      {children}
    </div>
  )
}
