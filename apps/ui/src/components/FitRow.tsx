import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

/** The room that something needs at least: what it may shrink to, or its width. */
const least = (el: HTMLElement) => parseFloat(getComputedStyle(el).minWidth) || el.offsetWidth

/**
 * A row of buttons as long as all of them fit side by side, and `instead` where they do not. The
 * row stays on the page out of sight then, because its width says when there is room again. In a line
 * that does not wrap, what stands beside it gets its room first.
 */
export function FitRow({ children, instead }: { children: ReactNode; instead: ReactNode }) {
  const box = useRef<HTMLDivElement>(null),
    row = useRef<HTMLDivElement>(null)
  const [fits, set] = useState(true)
  useLayoutEffect(() => {
    const around = box.current!.parentElement!
    const look = () => {
      const { display, flexWrap, columnGap, paddingLeft, paddingRight } = getComputedStyle(around)
      let room = around.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      if (display === 'flex' && flexWrap === 'nowrap')
        for (const el of around.children)
          if (el !== box.current) room -= least(el as HTMLElement) + (parseFloat(columnGap) || 0)
      // While it is hidden nothing has a width.
      if (room > 0) set(row.current!.offsetWidth <= room)
    }
    look()
    const sizes = new ResizeObserver(look)
    sizes.observe(around)
    sizes.observe(row.current!)
    for (const el of around.children) sizes.observe(el)
    return () => sizes.disconnect()
  }, [])
  return (
    <div className="fitRow" data-fits={fits} ref={box}>
      <div className="fitAll">
        <div ref={row}>{children}</div>
      </div>
      {!fits && instead}
    </div>
  )
}
