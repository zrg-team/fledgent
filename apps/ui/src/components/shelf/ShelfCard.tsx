import type { ReactNode } from 'react'

/**
 * One thing to add. A click on the card opens everything about it beside the page, and the button at
 * its foot adds it.
 */
export function ShelfCard({
  mark,
  name,
  by,
  grade,
  about,
  waiting = false,
  chips,
  trend,
  facts,
  action,
  on,
  open,
}: {
  mark: ReactNode
  name: string
  by?: string
  /** At the end of its head. */
  grade?: ReactNode
  about: string
  /** The text is still on its way. */
  waiting?: boolean
  chips: ReactNode
  trend?: ReactNode
  facts: ReactNode
  action: ReactNode
  /** Its details are open. */
  on: boolean
  open: () => void
}) {
  return (
    <article
      className="card shelfCard"
      data-on={on}
      onClick={(e) => {
        if (!(e.target as Element).closest('.btn')) open()
      }}
    >
      <button className="shelfCardHead" aria-expanded={on}>
        {mark}
        <span className="shelfName">
          <b>{name}</b>
          {by && <small className="cut">{by}</small>}
        </span>
        {grade}
      </button>
      <p data-waiting={waiting}>{about}</p>
      <div className="shelfChips">
        <span>{chips}</span>
        {trend}
      </div>
      <div className="shelfFoot">
        <span>{facts}</span>
        {action}
      </div>
    </article>
  )
}
