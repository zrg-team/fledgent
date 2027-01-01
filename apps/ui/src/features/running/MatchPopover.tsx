import { ArrowUpRight, ChevronLeft, ChevronRight, MessageSquareText, Search, X } from 'lucide-react'
import { useState } from 'react'
import type { CanvasBoard } from '../../components/canvas/board'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import type { Open } from './nodes'
import type { Matches } from './RunningSearch'
import type { Result } from './searchMatches'
import { useAnchor } from './useAnchor'

type Props = {
  board: CanvasBoard
  current: Result
  rows: Matches['rows']
  open: Open
  conversations: number
  showConversation: () => void
}
export function MatchPopover({ board, current, rows, open, conversations, showConversation }: Props) {
  const { t } = useI18n()
  const [hidden, hide] = useState(false)
  const [selected, select] = useState<{ id: string; place: number }>()
  const ref = useAnchor(board, current.id, { hidden })
  if (hidden) return null
  const { message, session, task } = current
  const count = message?.hits.length ?? 0
  // Stay on an older message if a newer match arrives while it is being read.
  const at =
    selected && message
      ? Math.max(
          0,
          message.hits.findIndex((h) => h.id === selected.id && h.place === selected.place),
        )
      : 0
  const hit = message?.hits[at]
  const view = () => {
    if (!message || !session || !hit) return
    const match = { text: message.text, hit }
    if (task) open({ pane: 'task', session, id: task, talk: true, match })
    else open({ pane: 'session', id: session, talk: true, match })
  }
  const Icon = message ? MessageSquareText : Search
  const title = hit ? t(`running.hit_${hit.kind}`) : t('running.matchDetails')
  return (
    <div
      className="rnPop rnFindPopover"
      ref={ref}
      role="group"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          hide(true)
        }
      }}
    >
      <header>
        <Icon aria-hidden="true" />
        <b className="cut">{title}</b>
        {message && count > 1 && (
          <div className="rnFindSteps">
            <button
              className="iconBtn"
              aria-label={t('running.newerMatch')}
              data-tip={t('running.newerMatch')}
              onClick={() => select(message.hits[(at + count - 1) % count])}
            >
              <ChevronLeft />
            </button>
            <span title={t('running.messageCount', { count: message.count })}>
              {at + 1}/{count}
              {message.count > count ? '+' : ''}
            </span>
            <button
              className="iconBtn"
              aria-label={t('running.olderMatch')}
              data-tip={t('running.olderMatch')}
              onClick={() => select(message.hits[(at + 1) % count])}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        <button
          className="iconBtn"
          aria-label={t('running.closeMatch')}
          data-tip={t('running.closeMatch')}
          onClick={() => hide(true)}
        >
          <X />
        </button>
      </header>
      {hit && (
        <p>
          <Marked text={hit.text} marks={hit.marks} />
        </p>
      )}
      {rows.slice(0, message ? 1 : 3).map((row) => (
        <p key={row.field + row.text}>
          <span>{t(`running.hit_${row.field}`)} </span>
          <Marked text={row.text} marks={row.marks} />
        </p>
      ))}
      {!rows.length && !message && <p>{t('running.similar')}</p>}
      {!message && conversations > 0 && (
        <button className="rnFindRelated" onClick={showConversation}>
          <MessageSquareText aria-hidden="true" />
          {t('running.showChats', { count: conversations })}
        </button>
      )}
      {message && (
        <button className="rnFindConversation" onClick={view}>
          {t('running.viewMessage')}
          <ArrowUpRight />
        </button>
      )}
    </div>
  )
}
