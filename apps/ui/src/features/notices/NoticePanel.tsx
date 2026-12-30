import type { Snapshot } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { AppNews } from '../update/model'
import { UpdateItem } from '../update/UpdateItem'
import { leads, type Notice, type Work } from './model'
import { NoticeMark } from './Toast'
import { WorkItem } from './WorkItem'

/** Everything that runs now, and below it what has happened since the app was opened. */
export function NoticePanel({
  db,
  works,
  update,
  list,
  clear,
  follow,
  openRun,
}: {
  db: Snapshot
  works: Work[]
  /** A new version of the app that is not installed yet. */
  update?: AppNews
  list: Notice[]
  clear: () => void
  follow: (notice: Pick<Notice, 'id' | 'op' | 'outcome' | 'open'>) => void
  openRun: (run: string) => void
}) {
  const { t } = useI18n()
  // A single task shows its details at once. With more of them the user chooses.
  const [chosen, choose] = useState<string | null>()
  const shown = chosen === undefined && works.length === 1 ? works[0].key : chosen
  return (
    <>
      <header>
        <h2>{t('notices.title')}</h2>
        {list.length > 0 && (
          <button className="link" onClick={clear}>
            {t('notices.clear')}
          </button>
        )}
      </header>
      {/* What goes on in the background does not end with the window. */}
      {update && <UpdateItem news={update} busy={works.filter((w) => !w.auto).length} />}
      {works.length > 0 && (
        <ul aria-label={t('notices.now')}>
          {works.map((w) => (
            <WorkItem
              key={w.key}
              work={w}
              agents={db.agents}
              open={shown === w.key}
              toggle={() => choose(shown === w.key ? null : w.key)}
              follow={() => follow(w)}
              openRun={w.run ? () => openRun(w.run!) : undefined}
            />
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <ul className="noticeRows" aria-label={t('notices.earlier')}>
          {list.map((n) => (
            <Row key={n.key} notice={n} db={db} follow={() => follow(n)} />
          ))}
        </ul>
      )}
      {!update && !works.length && !list.length && (
        <div className="noticeEmpty">
          <b>{t('notices.empty')}</b>
          <small>{t('notices.emptyHint')}</small>
        </div>
      )}
    </>
  )
}

function Row({ notice: n, db, follow }: { notice: Notice; db: Snapshot; follow: () => void }) {
  const { t, fmt } = useI18n()
  const name = db.agents.find((a) => a.id === n.id)?.name
  const body = (
    <>
      <NoticeMark notice={n} />
      <span>
        <b>{n.say(t)}</b>
        {n.failed && <small className="noticeWhy">{translateText(n.failed, t)}</small>}
        <small>{[name, fmt.time(n.at)].filter(Boolean).join(' · ')}</small>
      </span>
    </>
  )
  return (
    <li data-unread={n.unread}>
      {leads(n) ? (
        <button onClick={follow}>
          {body}
          {n.open || n.outcome ? <em>{n.open?.label(t) ?? t('notices.result')}</em> : <ChevronRight />}
        </button>
      ) : (
        <div>
          {body}
          {n.undo && (
            <button className="link" onClick={n.undo}>
              {t('notices.undo')}
            </button>
          )}
        </div>
      )}
    </li>
  )
}
