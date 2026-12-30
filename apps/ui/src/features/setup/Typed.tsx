import { useEffect, useState } from 'react'
import { calm } from './calm'

/** Words that appear as if somebody says them. The box has its full size from the start. */
export function Typed({ text, delay = 0 }: { text: string; delay?: number }) {
  const [at, go] = useState(() => (calm() ? text.length : 0))
  useEffect(() => {
    if (calm()) return go(text.length)
    go(0)
    let n = -Math.round(delay / 18),
      timer = setInterval(() => {
        go(Math.max(0, ++n))
        if (n >= text.length) clearInterval(timer)
      }, 18)
    return () => clearInterval(timer)
  }, [text])
  return (
    <>
      <span aria-hidden="true">
        {text.slice(0, at)}
        <span className="obUnsaid">{text.slice(at)}</span>
      </span>
      <span className="obOnlyRead">{text}</span>
    </>
  )
}
