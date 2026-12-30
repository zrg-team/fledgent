import { ChevronsUpDown } from 'lucide-react'
import { createContext, type ReactNode, useContext, useId, useRef } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useDismiss } from '../../lib/useDismiss'
import { CountBadge } from './Fold'
import type { Counts } from './list'
import { type Named, SessionId } from './SessionId'

/** The list of all sessions while there is no room for it beside the terminal. */
type Picker = {
  open: boolean
  show: (open: boolean) => void
  /** All sessions, and how those that are not on the page are doing. */
  counts: Counts
  list: ReactNode
}
/** Absent when the list stands beside the terminal, or when all sessions are side by side. */
export const PickerContext = createContext<Picker | undefined>(undefined)

/**
 * What is on the page, at the start of its header. With little room it is also the way to all
 * other sessions, which open in a list below it.
 */
export function PaneTitle({
  mark,
  title,
  about,
  hint,
  session,
}: {
  mark: ReactNode
  title: string
  about?: string
  /** The whole text, when `about` has only a part of it. */
  hint?: string
  /** Its ID stands after `about`. */
  session?: Named
}) {
  const { t } = useI18n()
  const picker = useContext(PickerContext)
  const box = useRef<HTMLDivElement>(null),
    list = useId()
  useDismiss(box, !!picker?.open, () => picker?.show(false))
  const name = (
    <>
      {mark}
      <span className="tmTitle">
        <b className="cut" title={title}>
          {title}
        </b>
        {about && (
          <small>
            <span className="cut" title={hint}>
              {about}
            </span>
            {/* With little room all of this is one button, and there cannot be another one in it. */}
            {session &&
              (picker ? <span className="tmId cut">{session.id}</span> : <SessionId {...session} />)}
          </small>
        )}
      </span>
    </>
  )
  if (!picker) return name
  const { open, show, counts } = picker
  return (
    <div className="tmPick" ref={box}>
      <button
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        onClick={() => show(!open)}
      >
        {name}
        <CountBadge counts={counts} />
        <ChevronsUpDown />
      </button>
      {open && (
        <div className="tmPickList" id={list} role="dialog" aria-label={t('terminals.sessions')}>
          {picker.list}
        </div>
      )}
    </div>
  )
}
