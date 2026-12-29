import type { TidyDone as Done, TidyPlace } from '@fledgent/contracts'
import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { tidyIcons } from './model'

const few = 5

/** What was changed lately, by the user or by itself. Each of them can be taken back. */
export function TidyDone({
  places,
  nameOf,
  busy,
  undo,
  open,
}: {
  places: TidyPlace[]
  /** Only on the page for all places. */
  nameOf?: (place: string) => string
  busy: boolean
  undo: (token: string) => void
  open: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const [all, showAll] = useState(false)
  const list = places
    .flatMap((p) => p.done.map((d) => ({ ...d, place: p.id })))
    .sort((a, b) => b.at - a.at)
  if (!list.length) return null
  const what = (d: Done) =>
    d.kind === 'merge'
      ? t('tidy.done_merge', { count: d.less })
      : d.kind === 'conflict'
        ? ''
        : t(`tidy.done_${d.kind}`)
  // "04:37 PM" stays in one line.
  const when = (d: Done) => fmt.moment(d.at).replaceAll(' ', '\u00a0')
  return (
    <section>
      <h3>{t('tidy.done')}</h3>
      <ul className="rowList tidyDone">
        {(all ? list : list.slice(0, few)).map((d) => {
          const Icon = tidyIcons[d.kind]
          return (
            <li key={d.token} className="row">
              <Icon />
              <span>
                {d.id ? (
                  <button className="link" onClick={() => open(d.id!)}>
                    {d.title}
                  </button>
                ) : (
                  <b className="cut">{d.title}</b>
                )}
                {d.summary && (
                  <small className="cut" title={d.summary}>
                    {d.summary}
                  </small>
                )}
                <small>
                  {[what(d), nameOf?.(d.place), when(d)].filter(Boolean).join(' · ')}
                  {d.auto && (
                    <em className="autoTag" data-tip={t('tidy.tagHint')}>
                      {t('grow.tag')}
                    </em>
                  )}
                </small>
              </span>
              <button
                className="iconBtn small"
                aria-label={t('notices.undo')}
                data-tip={t('notices.undo')}
                disabled={busy}
                onClick={() => undo(d.token)}
              >
                <RotateCcw />
              </button>
            </li>
          )
        })}
      </ul>
      {!all && list.length > few && (
        <button className="link" onClick={() => showAll(true)}>
          {t('tidy.allFacts', { count: list.length })}
        </button>
      )}
      <small>{t('tidy.doneHint')}</small>
    </section>
  )
}
