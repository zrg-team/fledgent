import { createContext, type ReactNode, useContext } from 'react'
import { createPortal } from 'react-dom'

/** The free part of the row above a page of an agent. */
export const BarPlace = createContext<HTMLElement | null>(null)

/** One fact of a page. Its numbers stand out a little. */
export function Fact({ children: text }: { children: string }) {
  return (
    <span>{text.split(/(\d[\d.,]*)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</span>
  )
}

/**
 * What a page says about itself in a few words, and its tools. In an agent they stand beside the pages
 * of the open tab. A page of the main menu has no such row, so it gets one of its own with its `title`.
 */
export function PageBar({
  title,
  lead,
  facts,
  children,
}: {
  title?: string
  /** Comes first, like a choice that changes the whole page. */
  lead?: ReactNode
  facts?: ReactNode
  children?: ReactNode
}) {
  const place = useContext(BarPlace)
  const inside = (
    <>
      {lead}
      {facts && <div className="barFacts">{facts}</div>}
      {children && <div className="barTools">{children}</div>}
    </>
  )
  if (title)
    return (
      <header className="pageHead">
        <h1>{title}</h1>
        {inside}
      </header>
    )
  return place && createPortal(inside, place)
}
