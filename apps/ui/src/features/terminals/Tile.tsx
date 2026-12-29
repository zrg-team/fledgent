import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useVisible } from '../../lib/useVisible'

/** So near to the visible part it is drawn already, in pixels. */
const near = 300
/** Whoever scrolls back soon finds it as it was. */
const stays = 3000

/**
 * A place side by side with others. What belongs there is only drawn while it can be seen, because
 * each terminal needs the graphics card, and that has room for a few of them.
 */
export function Tile({ keep, children }: { keep: boolean; children: () => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const visible = useVisible(box, near),
    [drawn, setDrawn] = useState(false)
  useEffect(() => {
    if (visible) return setDrawn(true)
    const timer = window.setTimeout(() => setDrawn(false), stays)
    return () => clearTimeout(timer)
  }, [visible])
  return (
    <div className="tmTile" ref={box}>
      {(drawn || keep) && children()}
    </div>
  )
}
