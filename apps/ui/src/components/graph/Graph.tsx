import { useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { Frame, GraphBoard, Hub, Picture } from './board'

/**
 * A map of dots and lines that moves like real things. All dots are one picture, so the one that
 * somebody has reached with the arrow keys is also there as a text for screen readers.
 */
export function Graph({
  board,
  picture,
  face,
  frame,
  matches,
  chosen = '',
  label,
  say,
  open,
  children,
}: {
  board: GraphBoard
  /** It has to stay the same object as long as nothing has changed. */
  picture: Picture
  /** The picture of a hub. */
  face: (hub: Hub) => ReactNode
  /** How the map lies in its part of the page. An equal one is the same object. */
  frame: Frame
  /** Those that the filters leave. The others fade. */
  matches?: (id: string) => boolean
  /** The dot whose details are open. */
  chosen?: string
  label: string
  /** A dot in words. */
  say: (id: string) => string
  open: (id: string) => void
  /** What lies above the map, such as a text about the dot below the pointer. */
  children?: ReactNode
}) {
  const room = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    layer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => board.attach(room.current!, canvas.current!, layer.current!, frame), [board])
  useLayoutEffect(() => board.lay(frame), [board, frame])
  useLayoutEffect(() => board.show(picture), [board, picture])
  useLayoutEffect(() => board.filter(matches), [board, matches])
  useLayoutEffect(() => board.choose(chosen), [board, chosen])
  useLayoutEffect(() => void (board.open = open), [board, open])
  const focused = useSyncExternalStore(board.follow, () => board.focused)
  return (
    <div
      className="canvas graph"
      role="listbox"
      aria-label={label}
      aria-activedescendant={focused ? 'graphDot' : undefined}
      tabIndex={0}
      ref={room}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {/* They move with every picture, so the board puts them into their place itself. */}
      <div className="graphHubs" ref={layer} aria-hidden="true">
        {picture.hubs.map((hub) => (
          <div key={hub.id} data-root={hub.root} style={{ '--k': hub.color } as CSSProperties}>
            <span className="graphFace">{face(hub)}</span>
            <span className="graphName">
              {hub.name}
              {hub.count && <em> {hub.count}</em>}
            </span>
          </div>
        ))}
      </div>
      {focused && (
        <div id="graphDot" className="graphDot" role="option" aria-selected={focused === chosen}>
          {say(focused)}
        </div>
      )}
      {children}
    </div>
  )
}
