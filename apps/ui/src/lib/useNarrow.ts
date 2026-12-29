import { type RefObject, useLayoutEffect, useState } from 'react'

/** Whether an element is at most `limit` pixels wide. Only a change of that draws the page again. */
export function useNarrow(el: RefObject<HTMLElement | null>, limit: number) {
  const [narrow, set] = useState(false)
  useLayoutEffect(() => {
    const box = el.current!
    // While it is hidden it has no width, and stays as it was.
    const look = () => box.clientWidth && set(box.clientWidth <= limit)
    look()
    const sizes = new ResizeObserver(look)
    sizes.observe(box)
    return () => sizes.disconnect()
  }, [limit])
  return narrow
}
