import { Mail } from 'lucide-react'
import type { CSSProperties } from 'react'

const at = (more: Record<string, string | number>) => more as CSSProperties

/** Books that all lie open. Once it is on they stand in the shelf, and one is taken out. */
export const DemandArt = () => (
  <span className="artShelf">
    <u />
    {[34, 46, 38, 50, 42, 36, 48].map((tall, i) => (
      <i
        key={i}
        style={at({ '--x': i - 3, '--tall': tall + 'px', '--turn': ((i * 37) % 50) - 25 + 'deg' })}
      />
    ))}
  </span>
)

/** Many tools. Once it is on they become one. */
export const FreehandArt = () => (
  <span className="artTools">
    {Array.from({ length: 28 }, (_, i) => (
      <i key={i} style={at({ '--x': (i % 7) - 3, '--y': Math.floor(i / 7) - 1.5 })} />
    ))}
    <b>$_</b>
  </span>
)

/** Where each note lies while it is off, how far it is turned, and its place on the board. */
const notes = [
  [-62, -34, -14, -1, 0],
  [18, -44, 9, -1, 1],
  [70, -22, 16, 0, 0],
  [-24, 6, 7, -1, 2],
  [44, 30, -11, 0, 1],
  [-72, 38, 12, 1, 0],
] as const
/** Loose notes. Once it is on they lie in the columns of a board. */
export const TasksArt = () => (
  <span className="artBoard">
    {[-1, 0, 1].map((x) => (
      <u key={x} style={at({ '--x': x })} />
    ))}
    {notes.map(([x, y, turn, column, row], i) => (
      <i
        key={i}
        style={at({
          ...{ '--x': x + 'px', '--y': y + 'px', '--turn': turn + 'deg' },
          ...{ '--column': column, '--row': row },
        })}
      />
    ))}
  </span>
)

/** Two sessions. Once it is on, what one of them says arrives at the other. */
export const TalkArt = () => (
  <span className="artTalk">
    {[0, 1].map((side) => (
      <span key={side}>
        {(side ? [100, 62, 80] : [84, 100, 54]).map((w, i) => (
          <u key={i} style={at({ '--w': w + '%' })} />
        ))}
      </span>
    ))}
    <i>
      <Mail />
    </i>
  </span>
)
