import type { Level as Name } from './effort'
import { levels } from './effort'

/** Four bars, like the strength of a signal: how complicated something is. */
export function Level({ level }: { level: Name }) {
  const at = levels.indexOf(level)
  return (
    <span className="rnLevel" aria-hidden="true">
      {levels.map((x, i) => (
        <i key={x} data-on={i <= at} />
      ))}
    </span>
  )
}
