import { type ComponentProps, createContext, type ReactNode, useContext, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNarrow } from '../../lib/useNarrow'

/** Where the panel goes. The element is null until the frame is there. */
const Place = createContext<{ el: HTMLElement | null; below: boolean }>({ el: null, below: false })
/** With less room than this, the panel goes below the page. The same number is in details.css. */
const both = 700

/**
 * A page and, to its right, the room for one panel. The panel is as high as the page and the row above
 * it together. The page gets narrower for it, so nothing on it is ever covered.
 */
export function DetailsFrame({ children }: { children: ReactNode }) {
  const [el, setPlace] = useState<HTMLElement | null>(null)
  const frame = useRef<HTMLDivElement>(null),
    below = useNarrow(frame, both)
  return (
    <Place value={{ el, below }}>
      <div className="detailsPage" ref={frame}>
        <div className="universe">{children}</div>
        <div className="detailsPlace" ref={setPlace} />
      </div>
    </Place>
  )
}

/** Whether there is not enough room for the page and the panel side by side. */
export const useBelow = () => useContext(Place).below

/** The panel. Whatever is on the page can open it, and only one is open at a time. */
export function Beside({
  name,
  label,
  children,
  ...more
}: { name: string; label: string } & ComponentProps<'div'>) {
  const { el } = useContext(Place)
  return (
    el &&
    createPortal(
      <div className={'beside ' + name} role="region" aria-label={label} {...more}>
        {children}
      </div>,
      el,
    )
  )
}
