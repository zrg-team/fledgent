import { clients } from '@fledgent/contracts'
import { type KeyboardEvent, useMemo, useState } from 'react'
import { names } from '../../lib/clients'
import { type Column, topOf } from './series'

/** How many names have room below the columns. */
const most = 7

/** Columns with one part for each client. Beside the one that the user looks at stand its figures. */
export function Columns({
  label,
  list,
  show,
  tick = show,
  whole = false,
}: {
  label: string
  list: Column[]
  show: (value: number) => string
  /** The same for the numbers at the edge, as short as it can be. */
  tick?: (value: number) => string
  /** The figures count things, so there is no half of one. */
  whole?: boolean
}) {
  const [at, look] = useState<number>()
  const top = topOf(Math.max(0, ...list.map((c) => c.by.reduce((n, v) => n + v, 0))), whole)
  const every = Math.ceil(list.length / most),
    last = list.length - 1
  const hot = at === undefined ? undefined : list[at]
  const bars = useMemo(
    () =>
      list.map(({ key, title, sum, more, by }, i) => (
        <div
          key={key}
          className="plotBar"
          role="img"
          aria-label={[title, sum, more].filter(Boolean).join(' · ')}
          // One stop for the Tab key. The arrow keys go from column to column.
          tabIndex={i === last ? 0 : -1}
          onPointerEnter={() => look(i)}
          onFocus={() => look(i)}
        >
          {by.map(
            (v, j) =>
              v > 0 && (
                <i
                  key={j}
                  data-client={clients[j]}
                  style={{ height: (100 * v) / top + '%', animationDelay: i * 14 + 'ms' }}
                />
              ),
          )}
        </div>
      )),
    [list, top, last],
  )
  function walk(e: KeyboardEvent<HTMLElement>) {
    const { key, currentTarget } = e
    const next = { ArrowLeft: (at ?? last) - 1, ArrowRight: (at ?? last) + 1, Home: 0, End: last }[key]
    if (next === undefined) return
    e.preventDefault()
    ;(currentTarget.children[Math.max(0, Math.min(last, next))] as HTMLElement).focus()
  }
  return (
    <div className="plot">
      <div className="plotAxis" aria-hidden="true">
        {[1, 0.5, 0].map((n) => (
          <span key={n}>{n ? tick(n * top) : '0'}</span>
        ))}
      </div>
      <div className="plotRoom">
        <div
          className="plotBars"
          role="group"
          aria-label={label}
          onKeyDown={walk}
          onPointerLeave={() => look(undefined)}
          onBlur={() => look(undefined)}
        >
          {bars}
        </div>
        {hot && (
          <div
            className="plotTip"
            data-side={at! < list.length / 2 ? 'right' : 'left'}
            style={{ left: (100 * (at! + 0.5)) / list.length + '%' }}
            aria-hidden="true"
          >
            <small>{hot.title}</small>
            <strong>{hot.sum}</strong>
            {clients.map(
              (c, i) =>
                hot.by[i] > 0 && (
                  <span key={c}>
                    <i data-client={c} />
                    {names[c]}
                    <b>{show(hot.by[i])}</b>
                  </span>
                ),
            )}
            {hot.more && <small>{hot.more}</small>}
          </div>
        )}
      </div>
      {/* The last one is today, so it always has its name. */}
      <div className="plotNames" aria-hidden="true">
        {list.map(({ key, name }, i) => (
          <span key={key}>{(last - i) % every === 0 && name}</span>
        ))}
      </div>
    </div>
  )
}
