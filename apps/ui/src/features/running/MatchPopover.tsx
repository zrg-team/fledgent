import { ArrowUpRight, ChevronLeft, ChevronRight, MessageSquareText, Search, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { CanvasBoard } from '../../components/canvas/board'
import { Marked } from '../../components/Marked'
import { useI18n } from '../../i18n/I18nProvider'
import type { Open } from './nodes'
import type { Matches } from './RunningSearch'
import type { Result } from './searchMatches'

type Props = {
  board: CanvasBoard
  current: Result
  rows: Matches['rows']
  open: Open
  conversations: number
  showConversation: () => void
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))

/** The map may move or scale. Measure one node at rest and leave the animation to the compositor. */
function useAnchor(board: CanvasBoard, id: string, hidden: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const pop = ref.current,
      room = pop?.parentElement
    const sheet = room?.querySelector<HTMLElement>('.canvasSheet')
    if (!pop || !room || !sheet || hidden) return
    let frame = 0
    const position = () => {
      frame = 0
      if ('moving' in sheet.dataset || 'gliding' in sheet.dataset) {
        pop.style.visibility = 'hidden'
        return
      }
      const anchor = sheet.querySelector<HTMLElement>(`[data-port="${CSS.escape(id)}"]`)
      if (!anchor) {
        pop.style.visibility = 'hidden'
        return
      }
      const area = room.getBoundingClientRect()
      const node = anchor.getBoundingClientRect()
      if (
        node.right <= area.left ||
        node.left >= area.right ||
        node.bottom <= area.top ||
        node.top >= area.bottom
      ) {
        pop.style.visibility = 'hidden'
        return
      }
      const { offsetWidth: w, offsetHeight: h } = pop
      const x = (Math.max(area.left, node.left) + Math.min(area.right, node.right)) / 2 - area.left
      const left = clamp(x - w / 2, 10, area.width - w - 10)
      const above = node.top - area.top
      const below = area.bottom - node.bottom - 60
      const top = above >= h + 22 || above > below
      const y = top ? above - h - 13 : node.bottom - area.top + 13
      pop.style.transform =
        'translate(' + Math.round(left) + 'px,' + Math.round(clamp(y, 8, area.height - h - 8)) + 'px)'
      pop.style.setProperty('--tip', Math.round(clamp(x - left, 20, w - 20)) + 'px')
      pop.dataset.side = top ? 'top' : 'bottom'
      pop.style.visibility = 'visible'
    }
    const queue = () => {
      frame ||= requestAnimationFrame(position)
    }
    const observer = new ResizeObserver(queue)
    observer.observe(room)
    observer.observe(pop)
    const moved = new MutationObserver(queue)
    moved.observe(sheet, { attributes: true, attributeFilter: ['data-moving', 'data-gliding'] })
    const stop = board.trail(queue)
    queue()
    return () => {
      observer.disconnect()
      moved.disconnect()
      stop()
      cancelAnimationFrame(frame)
    }
  }, [board, id, hidden])
  return ref
}

export function MatchPopover({ board, current, rows, open, conversations, showConversation }: Props) {
  const { t } = useI18n()
  const [hidden, hide] = useState(false)
  const [selected, select] = useState<{ id: string; place: number }>()
  const ref = useAnchor(board, current.id, hidden)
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
      className="rnFindPopover"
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
