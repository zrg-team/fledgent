import { clients } from '@fledgent/contracts'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { type ChoiceItem, Choices } from '../Choices'
import type { Column } from './series'
import { Columns } from './Columns'

/** The chart of a report: what it shows, what the colors mean, and in which unit. */
export function ChartPart<Unit extends string>({
  title,
  about,
  units,
  unit,
  choose,
  ...columns
}: {
  title: string
  /** What stands out, or how to read it. */
  about: ReactNode
  units: ChoiceItem<Unit>[]
  unit: Unit
  choose: (unit: Unit) => void
  list: Column[]
  show: (value: number) => string
  tick?: (value: number) => string
  whole?: boolean
}) {
  const { t } = useI18n()
  const used = clients.filter((_, i) => columns.list.some((c) => c.by[i] > 0))
  return (
    <section>
      <div className="chartTop">
        <div>
          <h2>{title}</h2>
          <small>{about}</small>
        </div>
        {used.length > 1 && (
          <div className="legend" aria-hidden="true">
            {used.map((c) => (
              <span key={c}>
                <i data-client={c} />
                {names[c]}
              </span>
            ))}
          </div>
        )}
        <Choices label={t('report.unit')} items={units} chosen={unit} choose={choose} />
      </div>
      <Columns label={title} {...columns} />
    </section>
  )
}
