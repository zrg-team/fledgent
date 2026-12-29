import { useEffect, useState, useSyncExternalStore } from 'react'
import type { CanvasBoard, Link } from './board'

/** A light runs once along every wire when the map opens. As long as that takes, see canvas.css. */
const opening = 2600

/** The lines between the nodes of a map. Those on the highlighted path stand out. */
export function Wires({
  board,
  active,
  lit,
  moves,
}: {
  board: CanvasBoard
  active: string
  lit: Set<string>
  /** Something is on its way here right now. */
  moves?: (link: Link) => boolean
}) {
  const links = useSyncExternalStore(board.follow, () => board.links),
    gone = useSyncExternalStore(board.follow, () => board.gone)
  const [fresh, setFresh] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setFresh(false), opening)
    return () => clearTimeout(timer)
  }, [])
  return (
    <svg className="wires" aria-hidden="true" width="100%" height="100%">
      {gone.map(({ source, target, planned, d }) => (
        <g key={'gone ' + source + '-' + target} data-planned={planned} data-gone>
          <path d={d} />
        </g>
      ))}
      {links.map((link) => {
        const { source, target, planned, d, from, to } = link
        const on = !!active && lit.has(source) && lit.has(target),
          now = !!moves?.(link)
        return (
          <g
            key={source + '-' + target}
            data-link={source + '-' + target}
            data-planned={planned}
            data-fresh={link.fresh || undefined}
            data-highlight={active ? (on ? 'yes' : 'no') : 'normal'}
          >
            <path d={d} pathLength={link.fresh && !planned ? 1 : undefined} />
            {on && (
              <>
                <circle cx={from.x} cy={from.y} r="2.6" />
                <circle cx={to.x} cy={to.y} r="2.6" />
              </>
            )}
            {(on || now || (fresh && !planned)) && (
              <path
                className="wireLight"
                data-once={!on && !now}
                d={d}
                pathLength={100}
                // From left to right, as the map is read.
                style={on || now ? undefined : { animationDelay: 200 + from.x * 0.9 + 'ms' }}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}
