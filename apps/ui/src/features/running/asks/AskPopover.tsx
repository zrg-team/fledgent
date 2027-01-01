import { ChevronRight, MessageCircleQuestion, X } from 'lucide-react'
import { useCallback, useEffect } from 'react'
import type { CanvasBoard } from '../../../components/canvas/board'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { useCloseKey } from '../../../lib/useCloseKey'
import type { Open } from '../nodes'
import { useAnchor } from '../useAnchor'
import { AskForm } from './AskForm'
import { askName, type Asker } from './model'
import type { Asking } from './useAsking'

/** The question of a session at its node on the map. */
export function AskPopover({
  s,
  asking: { list, wish, next, hide, done },
  board,
  open,
}: {
  s: Asker
  asking: Asking
  board: CanvasBoard
  open: Open
}) {
  const { t } = useI18n()
  const ref = useAnchor(board, s.id, { holds: true, shown: enter })
  // One that opened by itself leaves the user where they are.
  function enter() {
    const pop = ref.current
    if (wish?.id === s.id && pop?.style.visibility === 'visible')
      pop.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true })
  }
  useEffect(enter, [wish])
  const title = t(askName(s.asks), { client: names[s.client] })
  const at = list.findIndex((x) => x.id === s.id)
  const close = useCallback(() => {
    const inside = ref.current?.contains(document.activeElement)
    hide()
    if (inside)
      document
        .querySelector<HTMLElement>(`[data-port="${CSS.escape(s.id)}"] .rnAsked`)
        ?.focus({ preventScroll: true })
  }, [hide, s.id])
  useCloseKey(close)
  return (
    <div
      className="rnPop rnAskPop"
      ref={ref}
      role="group"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        close()
      }}
    >
      <header>
        <MessageCircleQuestion aria-hidden="true" />
        <b className="cut">{title}</b>
        {list.length > 1 && (
          <button
            className="askNext"
            aria-label={t('running.askNext')}
            data-tip={t('running.askNext')}
            onClick={() => next(s.id)}
          >
            {at + 1}/{list.length}
            <ChevronRight />
          </button>
        )}
        <button
          className="iconBtn"
          aria-label={t('running.askHide')}
          data-tip={t('running.askHide')}
          onClick={close}
        >
          <X />
        </button>
      </header>
      <AskForm s={s} done={done} talk={() => open({ pane: 'session', id: s.id, talk: true })} />
    </div>
  )
}
