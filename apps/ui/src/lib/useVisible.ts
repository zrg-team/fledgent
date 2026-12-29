import { type RefObject, useEffect, useState } from 'react'

/** Whether a part of the page can be seen, so that the rest of a long page can stay quiet. */
export function useVisible(ref: RefObject<HTMLElement | null>, near = 80) {
  const [visible, set] = useState(false)
  useEffect(() => {
    const watcher = new IntersectionObserver(([x]) => set(x.isIntersecting), { rootMargin: near + 'px' })
    watcher.observe(ref.current!)
    return () => watcher.disconnect()
  }, [])
  return visible
}
