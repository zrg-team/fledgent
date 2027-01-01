import { ArrowUpRight, CheckCheck, GitBranch, Layers, Repeat2 } from 'lucide-react'
import { useState } from 'react'
import { Choices } from '../../components/Choices'
import { useI18n } from '../../i18n/I18nProvider'
import type { Inspect } from './Evidence'
import type { activity, Comparison, Slice, Summary } from './outcomes'

type Chart = ReturnType<typeof activity>

export function Overview({
  comparison,
  chart,
  show,
}: {
  comparison: Comparison
  chart: Chart
  show: Inspect
}) {
  const { sum, rows } = comparison
  const { t, fmt } = useI18n()
  const inspect = (slice: Slice) => show({ title: t('app.page_productivity'), rows, slice })
  const cards = [
    {
      id: 'single',
      name: t('productivity.single'),
      value: sum.single,
      total: sum.linked,
      Icon: CheckCheck,
    },
    {
      id: 'repeat',
      name: t('productivity.repeat'),
      value: sum.linked - sum.single,
      Icon: Repeat2,
    },
    {
      id: 'shared',
      name: t('productivity.shared'),
      value: sum.shared,
      Icon: Layers,
    },
    {
      id: 'blocked',
      name: t('tasks.blocked'),
      value: sum.blocked,
      Icon: GitBranch,
    },
  ] as const
  return (
    <>
      <div className="prodHero card">
        <div className="prodProgress">
          <button
            className="prodRing"
            onClick={() => inspect('all')}
            aria-label={t('productivity.completion') + ' ' + fmt.percent(sum.solved / sum.total)}
          >
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="52" pathLength="100" />
              <circle
                cx="60"
                cy="60"
                r="52"
                pathLength="100"
                strokeDasharray={(100 * (sum.solved + sum.working)) / sum.total + ' 100'}
              />
              <circle
                cx="60"
                cy="60"
                r="52"
                pathLength="100"
                strokeDasharray={(100 * sum.solved) / sum.total + ' 100'}
              />
            </svg>
            <span>
              <strong>{fmt.percent(sum.solved / sum.total)}</strong>
              <small>
                {fmt.number(sum.solved)} / {fmt.number(sum.total)}
              </small>
            </span>
          </button>
          <div className="prodLegend">
            <h2>{t('productivity.completion')}</h2>
            {(
              [
                ['solved', t('productivity.solved'), sum.solved],
                ['working', t('tasks.progress'), sum.working],
                ['todo', t('tasks.todo'), sum.total - sum.solved - sum.working],
              ] as const
            ).map(([id, label, n]) => (
              <button key={id} disabled={!n} onClick={() => inspect(id)}>
                <i data-stage={id} />
                {label}
                <b>{fmt.number(n)}</b>
              </button>
            ))}
          </div>
        </div>
        <Activity chart={chart} show={show} />
        <div className="prodCards">
          {cards.map(({ id, name, value, Icon, ...card }) => (
            <button
              key={id}
              data-signal={id}
              data-alert={id === 'blocked' && !!value}
              disabled={!value}
              onClick={() => inspect(id)}
            >
              <span>
                <Icon />
                {name}
              </span>
              <strong>
                {'total' in card && !card.total ? '—' : fmt.number(value)}
                {'total' in card && !!card.total && <small> / {fmt.number(card.total)}</small>}
              </strong>
              {!!value && <ArrowUpRight />}
            </button>
          ))}
        </div>
      </div>
      <Quality sum={sum} inspect={inspect} />
    </>
  )
}

function Activity({ chart: { current, previous }, show }: { chart: Chart; show: Inspect }) {
  const { t, fmt } = useI18n()
  const [unit, choose] = useState<'tasks' | 'runs'>('tasks')
  const { bars } = current
  const value = (b: (typeof bars)[number]) => (unit === 'tasks' ? b.rows.length : b.runs)
  const high = Math.max(1, ...bars.map(value))
  const change = current[unit] - previous[unit]
  return (
    <section className="prodActivity">
      <div className="prodChartHead">
        <div>
          <h2>{t('productivity.activity', { count: bars.length })}</h2>
          <strong>{fmt.number(current[unit])}</strong>{' '}
          <small data-change={Math.sign(change)}>
            {change > 0 ? '+' : ''}
            {fmt.number(change)} {t('productivity.previous', { count: bars.length })}
          </small>
        </div>
        <Choices
          label={t('report.unit')}
          items={[
            { id: 'tasks', name: t('app.page_tasks') },
            { id: 'runs', name: t('tasks.runs') },
          ]}
          chosen={unit}
          choose={choose}
        />
      </div>
      <div className="prodBars">
        {bars.map((b) => {
          const title = fmt.day(b.day)
          const tip = title + ' · ' + t('productivity.day', { tasks: b.rows.length, runs: b.runs })
          return (
            <button
              key={b.day}
              aria-label={tip}
              data-tip={tip}
              disabled={!b.rows.length}
              onClick={() => show({ title, rows: b.rows, slice: 'all' })}
            >
              <i style={{ height: Math.max(3, (value(b) * 100) / high) + '%' }}>
                {value(b) > 0 &&
                  (bars.length <= 14 || b === bars.find((bar) => value(bar) === high)) && (
                    <small>{fmt.number(value(b))}</small>
                  )}
              </i>
            </button>
          )
        })}
      </div>
      <div className="prodDates">
        {[0, Math.floor(bars.length / 2), bars.length - 1].map((i) => (
          <small key={i}>{fmt.day(bars[i].day)}</small>
        ))}
      </div>
    </section>
  )
}

function Quality({ sum, inspect }: { sum: Summary; inspect: (slice: Slice) => void }) {
  const { t, fmt } = useI18n()
  const parts = [
    ['complete', t('productivity.allChecked'), sum.complete],
    ['gaps', t('productivity.unchecked'), sum.lists - sum.complete],
    ['missing', t('productivity.missing'), sum.solved - sum.lists],
  ] as const
  return (
    <section className="prodQuality card">
      <div>
        <h2>{t('productivity.quality')}</h2>
        <small>
          {fmt.number(sum.lists)} / {fmt.number(sum.solved)}
        </small>
      </div>
      <div>
        <div className="prodTrack" aria-hidden="true">
          {parts.map(([id, , n]) => n > 0 && <i key={id} data-stage={id} style={{ flex: n }} />)}
        </div>
        <div className="prodKeys">
          {parts.map(([id, label, n]) => (
            <button key={id} disabled={!n} onClick={() => inspect(id)}>
              <i data-stage={id} />
              {label}
              <b>{fmt.number(n)}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
