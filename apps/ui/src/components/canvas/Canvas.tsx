import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { CanvasBoard, Link } from './board'
import { CanvasTools } from './CanvasTools'
import { Lights, type Flow } from './Lights'
import { Wires } from './Wires'

/**
 * A map without edges. Drag the background to look around, or a node to put it somewhere else. The
 * wheel scrolls, and zooms together with Ctrl. Its buttons float in the corner.
 */
export function Canvas({
  board,
  label,
  name,
  flow,
  dock,
  overlay,
  children,
}: {
  board: CanvasBoard
  label: string
  /** The class with the layout: where the nodes are before somebody moves them. */
  name: string
  /** Tells which wires show something on its way, and in which direction it goes. */
  flow?: (link: Link) => Flow | undefined
  /** What can be done on this page. It floats at the bottom, in the middle. */
  dock?: ReactNode
  /** A layer kept at normal reading size even when the map is zoomed out. */
  overlay?: ReactNode
  /** What carries `data-move` can be dragged. */
  children: ReactNode
}) {
  const room = useRef<HTMLDivElement>(null),
    dots = useRef<HTMLElement>(null),
    sheet = useRef<HTMLDivElement>(null),
    ghosts = useRef<HTMLDivElement>(null)
  useLayoutEffect(
    () =>
      board.attach({
        room: room.current!,
        dots: dots.current!,
        sheet: sheet.current!,
        ghosts: ghosts.current!,
      }),
    [board],
  )
  return (
    <div className="mapRoom">
      <div className="canvas" role="region" aria-label={label} tabIndex={0} ref={room}>
        <i className="canvasDots" aria-hidden="true" ref={dots} />
        <div className={'canvasSheet ' + name} ref={sheet} {...board.first}>
          <Wires board={board} />
          <div className="canvasGhosts" aria-hidden="true" ref={ghosts} />
          {children}
          {/* After the nodes. What comes behind something that moves is a layer of its own. */}
          <Lights board={board} flow={flow} />
        </div>
      </div>
      {overlay}
      <div className="mapFoot">
        {dock}
        <CanvasTools board={board} />
      </div>
    </div>
  )
}
