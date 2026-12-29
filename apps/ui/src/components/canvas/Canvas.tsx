import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { CanvasBoard, Link } from './board'
import { CanvasTools } from './CanvasTools'
import type { Ports } from './useBoard'
import { Wires } from './Wires'

/**
 * A map without edges. Drag the background to look around, or a node to put it somewhere else. The
 * wheel scrolls, and zooms together with Ctrl. Its buttons float in the corner.
 */
export function Canvas({
  board,
  ports: { active, lit, near },
  label,
  name,
  moves,
  dock,
  children,
}: {
  board: CanvasBoard
  ports: Ports
  label: string
  /** The class with the layout: where the nodes are before somebody moves them. */
  name: string
  /** Tells which wires show something on its way. */
  moves?: (link: Link) => boolean
  /** What can be done on this page. It floats at the bottom, in the middle. */
  dock?: ReactNode
  /** What carries `data-move` can be dragged. */
  children: ReactNode
}) {
  const room = useRef<HTMLDivElement>(null),
    sheet = useRef<HTMLDivElement>(null),
    ghosts = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => board.attach(room.current!, sheet.current!, ghosts.current!), [board])
  return (
    <div className="mapRoom">
      <div className="canvas" role="region" aria-label={label} tabIndex={0} ref={room}>
        <div className={'canvasSheet ' + name} data-near={near || undefined} ref={sheet}>
          <Wires board={board} active={active} lit={lit} moves={moves} />
          <div className="canvasGhosts" aria-hidden="true" ref={ghosts} />
          {children}
        </div>
      </div>
      <div className="mapFoot">
        {dock}
        <CanvasTools board={board} />
      </div>
    </div>
  )
}
