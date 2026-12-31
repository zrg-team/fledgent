import type { Hit, SearchedSession, StoredSession } from '@fledgent/contracts'
import { memo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { ProjectName } from './Facts'
import { Snippet } from './Snippet'

/** A session of an earlier day. */
export const StoredRow = memo(function StoredRow({
  s,
  project,
  color,
  current,
  open,
}: {
  s: StoredSession
  /** Named only where the list has several projects. */
  project?: string
  color?: string
  current: boolean
  open: (s: StoredSession) => void
}) {
  const { t, fmt } = useI18n()
  const title = s.title ?? s.prompt ?? t('running.untitled')
  const about = [s.memberName && s.memberName + ' · ' + names[s.client], s.runs ? t('terminals.mood_open') : fmt.moment(s.used), s.branch]
  return (
    <button
      className="tmRow"
      data-mood={s.runs ? 'open' : 'ended'}
      aria-current={current || undefined}
      onClick={() => open(s)}
    >
      <span>
        <b className="cut" title={title}>
          {title}
        </b>
        <span className="tmDoing">
          {project && <ProjectName name={project} color={color} />}
          <span className="cut">{about.filter(Boolean).join(' · ')}</span>
        </span>
      </span>
    </button>
  )
})

/** A session whose conversation has the words of a search, with the newest places. */
export const SaidRow = memo(function SaidRow({
  s,
  project,
  color,
  current,
  hit,
  open,
}: {
  s: SearchedSession
  project?: string
  color?: string
  current: boolean
  /** The place that is on the page. */
  hit?: string
  open: (s: SearchedSession, hit?: Hit) => void
}) {
  const { t } = useI18n()
  const rest = s.count - s.hits.length
  return (
    <div className="tmSaid" data-on={current}>
      <StoredRow {...{ s, project, color }} current={current && !hit} open={() => open(s, s.hits[0])} />
      {s.hits.map((h) => (
        <button
          className="tmPlace"
          key={h.place + h.kind + h.id}
          aria-current={(current && hit === h.id) || undefined}
          onClick={() => open(s, h)}
        >
          <Snippet hit={h} />
        </button>
      ))}
      {rest > 0 && (
        <button className="tmPlace tmMorePlaces" onClick={() => open(s, s.hits[0])}>
          {t('terminals.morePlaces', { count: rest })}
        </button>
      )}
    </div>
  )
})
