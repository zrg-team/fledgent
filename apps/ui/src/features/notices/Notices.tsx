import type { Progress, Snapshot } from '@fledgent/contracts'
import { Bell } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { share as shareOf, shows, titleOf, waits } from '../update/model'
import { useUpdate } from '../update/store'
import { Toast } from './Toast'
import { percent, share, type Notice } from './model'
import { NoticePanel } from './NoticePanel'
import type { Notices as Messages } from './useNotices'

/**
 * The item of the main menu for everything that runs or has happened, in all projects. A ring shows
 * how far the work is, and a number how many messages are new. It opens the list with the details.
 */
export function Notices({
  db,
  works,
  notices,
  follow,
  openRun,
  small,
}: {
  db: Snapshot
  works: Progress[]
  notices: Messages
  /** Opens what a message or a task is about. */
  follow: (notice: Pick<Notice, 'id' | 'op' | 'outcome' | 'open'>) => void
  /** Shows what a task asks a client, and what that answers. */
  openRun: (run: string) => void
  /** Only the icon has room. */
  small: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const { list, latest, read, hide } = notices
  const unread = open ? [] : list.filter((n) => n.unread)
  // A new version of the app stands above the list until it is installed.
  const version = useUpdate(),
    update = version && shows(version) ? version : undefined
  const loading = update?.stage === 'loading',
    fresh = unread.length + (!open && update && waits(update) ? 1 : 0)
  const close = () => {
    setOpen(false)
    read()
  }

  const all = [...works.map(share), ...(loading ? [shareOf(update)] : [])],
    parts = all.filter((x) => x !== undefined)
  // As long as one amount is unknown there is no honest sum.
  const part =
    parts.length && parts.length === all.length
      ? parts.reduce((sum, x) => sum + x, 0) / parts.length
      : undefined
  const [first] = works
  const name = first && (db.agents.find((a) => a.id === first.id)?.name ?? t('notices.computer'))
  const done = first && percent(first)
  const state = [
    works.length > 1
      ? t('notices.running', { count: works.length })
      : first && name + (done === undefined ? '' : ` · ${done}%`),
    update && titleOf(update, t),
    unread.length > 0 && t('notices.unread', { count: unread.length }),
  ]
    .filter(Boolean)
    .join(' · ')
  const title = t('notices.title')
  const tone = unread.some((n) => n.failed) ? 'bad' : unread.some((n) => n.asks) ? 'ask' : 'done'
  function openFrom(notice: Parameters<typeof follow>[0]) {
    close()
    hide()
    follow(notice)
  }
  function show() {
    hide()
    setOpen(true)
  }
  return (
    <>
      <button
        ref={button}
        className="sideItem noticeButton"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={state ? title + ' · ' + state : title}
        data-tip={small ? (state ? title + ' · ' + state : title) : state || undefined}
        data-side="right"
        onClick={() => (open ? close() : show())}
      >
        <i className="noticeIcon" data-ring={!!first || loading || undefined}>
          <Bell />
          {(!!first || loading) && <Ring part={part} />}
        </i>
        <span className="sideName">{title}</span>
        {fresh > 0 ? (
          <em className="count" data-tone={tone}>
            {fresh}
          </em>
        ) : (
          part !== undefined && !small && <em className="count">{Math.floor(part * 100)}%</em>
        )}
      </button>
      {open && (
        <Popover at={button} close={close} label={title} align="beside" name="noticePanel">
          <NoticePanel
            {...{ db, works, list, update }}
            clear={notices.clear}
            follow={openFrom}
            openRun={(run) => {
              close()
              hide()
              openRun(run)
            }}
          />
        </Popover>
      )}
      {latest && !open && (
        <Toast
          key={latest.key}
          db={db}
          notice={latest}
          small={small}
          hide={hide}
          hold={notices.hold}
          follow={openFrom}
          showList={show}
        />
      )}
    </>
  )
}

/** How far the work is, around the icon. It turns while the amount of work is unknown. */
function Ring({ part }: { part?: number }) {
  return (
    <svg
      className={'noticeRing ' + (part === undefined ? 'turning' : '')}
      viewBox="0 0 30 30"
      aria-hidden="true"
    >
      <circle cx="15" cy="15" r="13" />
      <circle cx="15" cy="15" r="13" pathLength={100} strokeDasharray={`${(part ?? 0.28) * 100} 100`} />
    </svg>
  )
}
