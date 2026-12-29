import type { Note } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { AutoTag } from '../grow/AutoTag'

/** Rows of each group while the map shows the overview. */
const shown = 3

/** What the user said in sessions: first what waits for a decision, then what is in use. */
export function Conventions({
  ctx,
  expanded,
  inspect,
}: {
  ctx: Ctx
  expanded: boolean
  inspect: (n: Note) => void
}) {
  const { t } = useI18n()
  const { a, go } = ctx
  const groups = [
    { title: t('common.pendingReview'), notes: a.pending, all: () => go('inbox') },
    { title: t('map.approvedRules'), notes: a.policy.rules, all: () => go('library') },
  ].filter((g) => g.notes.length)
  if (!groups.length) return <small>{t('map.noRules')}</small>
  return groups.map(({ title, notes, all }) => (
    <div key={title} className="nodeLines">
      <small className="nodeGroup">
        {title} <em>{notes.length}</em>
      </small>
      {(expanded ? notes : notes.slice(0, shown)).map((n) => (
        <button key={n.id} className="nodeLine" title={n.text} onClick={() => inspect(n)}>
          <span className={expanded ? '' : 'cut'}>
            {n.text}
            {expanded && <small>{n.sessions.join(' · ') || t('map.noSessionIds')}</small>}
          </span>
          <em>
            <AutoTag of={n} />
            {t('common.sessions', { count: n.sessions.length })}
          </em>
        </button>
      ))}
      {!expanded && notes.length > shown && (
        <button className="nodeLine isHint" onClick={all}>
          {t('map.moreItems', { count: notes.length - shown })}
        </button>
      )}
    </div>
  ))
}
