import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

const width = 84
const height = 26
const edge = 4

/** Installs per week, oldest first. The pointer reads the value of one week. */
export function Trend({ weekly, label }: { weekly: number[]; label: string }) {
  const { t, fmt } = useI18n()
  const [at, read] = useState<number>()
  if (weekly.length < 2) return null
  const top = Math.max(...weekly, 1)
  const step = (width - edge * 2) / (weekly.length - 1)
  const x = (i: number) => edge + i * step
  const y = (n: number) => height - edge - (n / top) * (height - edge * 2)
  const last = weekly.length - 1
  const shown = at ?? last
  const say = (i: number) =>
    i === last
      ? t('skills.weekLast', { installs: fmt.compact(weekly[i]) })
      : t('skills.weekOf', { weeks: last - i + 1, installs: fmt.compact(weekly[i]) })
  return (
    <span
      className="trend"
      role="img"
      aria-label={label + '. ' + weekly.map((_, i) => say(i)).join(', ')}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        const i = Math.round((((e.clientX - box.left) / box.width) * width - edge) / step)
        read(Math.max(0, Math.min(last, i)))
      }}
      onPointerLeave={() => read(undefined)}
    >
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
        <polyline points={weekly.map((n, i) => x(i) + ',' + y(n)).join(' ')} />
        <circle cx={x(shown)} cy={y(weekly[shown])} r="3.5" />
      </svg>
      {at !== undefined && <span className="trendTip">{say(at)}</span>}
    </span>
  )
}
