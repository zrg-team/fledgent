import type { ReactNode } from 'react'
import type { CanvasBoard, Link } from '../canvas/board'
import { Canvas } from '../canvas/Canvas'
import { useBoard, usePorts, type Port } from '../canvas/useBoard'
import { PageBar } from '../PageBar'

/**
 * A page that shows a way from left to right: what goes in, what comes of it, and who gets it.
 * Freehand and the skills an agent has grown both look like this.
 */
export function FlowMap({
  name,
  place,
  label,
  facts,
  tools,
  notes,
  content,
  moves,
  columns,
  chosen = '',
  details,
  dialogs,
}: {
  /** The class with the widths of the columns. */
  name: string
  /** Where the arrangement of the nodes is kept. */
  place: string
  label: string
  /** The point of the page in one line. */
  facts: ReactNode
  /** What this page offers. */
  tools?: ReactNode
  notes?: ReactNode
  /** Everything that can add, remove or move a node. */
  content: [unknown, unknown?]
  /** Tells which wires show something on its way. */
  moves?: (link: Link) => boolean
  columns: (port: Port, board: CanvasBoard) => ReactNode[]
  /** The node whose details are open. */
  chosen?: string
  details?: ReactNode
  dialogs?: ReactNode
}) {
  const board = useBoard(place),
    port = usePorts(board, chosen, content[0], content[1])
  return (
    <>
      <PageBar facts={facts}>{tools}</PageBar>
      {notes}
      <Canvas
        board={board}
        label={label}
        name={'board ' + name}
        flow={(link) => (moves?.(link) ? 'on' : undefined)}
      >
        {columns(port, board).map((column, i) => (
          <div key={i} className="boardColumn">
            {column}
          </div>
        ))}
      </Canvas>
      {details}
      {dialogs}
    </>
  )
}
