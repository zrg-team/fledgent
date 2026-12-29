import type { Client, MemoryPage } from '@fledgent/contracts'
import { useMemo, type CSSProperties } from 'react'
import { ink } from '../../components/graph/inks'
import { useI18n } from '../../i18n/I18nProvider'
import { recent } from '../../lib/dates'
import { kindHues } from '../memory/hues'
import { allKinds } from '../memory/kinds'
import { growth, type Lesson } from './model'

/** Sessions of the last days, of one client or of all together. */
export function Days({
  daily,
  days,
  of,
}: {
  daily: Record<string, Record<string, number>>
  days: number
  of?: Client
}) {
  const { t, fmt } = useI18n()
  const list = recent(days).map((day) => ({
    day,
    count: of ? (daily[day]?.[of] ?? 0) : Object.values(daily[day] ?? {}).reduce((n, x) => n + x, 0),
  }))
  const most = Math.max(1, ...list.map((x) => x.count))
  return (
    <span className="whDays" role="img" aria-label={t('overview.lastDays', { count: days })}>
      {list.map(({ day, count }) => (
        <i
          key={day}
          data-none={!count || undefined}
          data-tip={fmt.day(day) + ' · ' + t('common.sessions', { count })}
          data-side="top"
        >
          <b style={{ height: Math.max(6, (count / most) * 100) + '%' }} />
        </i>
      ))}
    </span>
  )
}

/** What the project knew on each day. It only goes up while something is learned. */
export function Growth({ list, days }: { list: Lesson[]; days: number }) {
  const { t, fmt } = useI18n()
  const steps = useMemo(() => growth(list, days), [list, days])
  const most = Math.max(1, ...steps.map((x) => x.known))
  return (
    <span className="whGrowth" role="img" aria-label={t('overview.growthOf', { count: days })}>
      {steps.map(({ day, known, more }, i) => (
        <i
          key={day}
          data-more={more.length > 0 || undefined}
          data-side="top"
          data-tip={
            fmt.day(day) +
            ' · ' +
            t('overview.knew', { count: known }) +
            (more.length ? ' · ' + t('overview.plus', { count: more.length }) : '')
          }
          style={{ '--nth': i } as CSSProperties}
        >
          <b style={{ height: known ? Math.max(5, (known / most) * 100) + '%' : 0 }} />
        </i>
      ))}
    </span>
  )
}

const wide = 210,
  high = 74
/** The memories as dots in groups, in the colors of the Memory page. A picture, not the real map. */
export function Stars({ memory }: { memory: MemoryPage }) {
  const light = document.documentElement.dataset.scheme === 'light' ? 'light' : 'dark'
  const dots = useMemo(() => {
    const all = memory.list.slice(0, 60)
    const found = allKinds
      .map((kind) => ({ kind, own: all.filter((m) => m.kind === kind) }))
      .filter((g) => g.own.length)
      .sort((x, y) => y.own.length - x.own.length)
    // The largest group stands in the middle, the others to its left and right.
    const order = found.flatMap((g, i) => (i % 2 ? [] : [g])).reverse()
    order.push(...found.flatMap((g, i) => (i % 2 ? [g] : [])))
    const need = order.map((g) => 14 + Math.sqrt(g.own.length) * 13),
      sum = need.reduce((x, y) => x + y, 0)
    let left = 0
    const groups = order.map((g, i) => {
      const x = ((left + need[i]! / 2) / sum) * wide
      left += need[i]!
      return { ...g, x, y: high / 2 + (i % 2 ? 9 : -5) }
    })
    const dots = new Map<string, { x: number; y: number; hue: number }>()
    for (const { own, x, y, kind } of groups)
      own.forEach((m, i) => {
        const far = i ? 5.6 + 7.2 * Math.sqrt(i) : 0,
          angle = i * 2.39996 + groups.length
        dots.set(m.id, {
          x: x + Math.cos(angle) * far * 1.1,
          y: Math.min(high - 4, Math.max(4, y + Math.sin(angle) * far * 0.95)),
          hue: kindHues[kind],
        })
      })
    return dots
  }, [memory])
  const at = (i: number) => dots.get(memory.list[i]?.id ?? '')
  return (
    <svg className="whStars" viewBox={`0 0 ${wide} ${high}`} aria-hidden="true">
      {memory.links.map(([a, b]) => {
        const p = at(a),
          q = at(b)
        return (
          p &&
          q && (
            <line
              key={a + ' ' + b}
              {...{ x1: p.x, y1: p.y, x2: q.x, y2: q.y }}
              stroke={ink(p.hue, light)}
            />
          )
        )
      })}
      {[...dots].map(([id, { x, y, hue }], i) => (
        <circle key={id} cx={x} cy={y} r={i % 5 === 0 ? 5 : 3.6} fill={ink(hue, light)} />
      ))}
    </svg>
  )
}
