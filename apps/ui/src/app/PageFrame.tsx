import { type MouseEvent, type ReactNode, type Ref, useLayoutEffect, useRef } from 'react'

/** What a click can open the details of. */
const opens = 'tr, article, li, button'

/** A page that scrolls as a whole. The details of something on it stand beside it, see Beside.tsx. */
export function PageFrame({ ref, children }: { ref: Ref<HTMLElement>; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null),
    clicked = useRef<{ el: Element; top: number; at: number }>(undefined)
  useLayoutEffect(() => {
    const page = content.current!.parentElement!
    let width = page.clientWidth
    const look = () => {
      // Both edges of a page line up with the row above it, with and without a scroll bar.
      page.style.setProperty('--gutter', page.offsetWidth - page.clientWidth + 'px')
      // Details beside the page make it narrower. What was clicked stays below the pointer.
      const { el, top, at } = clicked.current ?? {}
      if (width !== page.clientWidth && el?.isConnected && performance.now() - at! < 600)
        page.scrollTop += el.getBoundingClientRect().top - top!
      width = page.clientWidth
    }
    look()
    const sizes = new ResizeObserver(look)
    sizes.observe(page)
    return () => sizes.disconnect()
  }, [])
  function remember({ target }: MouseEvent) {
    const el = (target as Element).closest(opens)
    clicked.current = el ? { el, top: el.getBoundingClientRect().top, at: performance.now() } : undefined
  }
  return (
    <main ref={ref} className="subspace">
      <div className="content" ref={content} onClickCapture={remember}>
        {children}
      </div>
    </main>
  )
}
