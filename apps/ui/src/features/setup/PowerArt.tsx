import type { Client } from '@fledgent/contracts'
import { clients as every } from '@fledgent/contracts'
import type { CSSProperties } from 'react'
import { Logo } from '../../components/Logo'

const nth = (i: number, more: Record<string, string | number> = {}) =>
  ({ '--n': i, ...more }) as CSSProperties

/** A note goes round, and lights up everybody it reaches. */
export function SyncArt({ clients }: { clients: readonly Client[] }) {
  const points = clients.map((_, i) => {
    const angle = (i / clients.length - 0.25) * Math.PI * 2
    return [Math.round(100 + 68 * Math.cos(angle)), Math.round(60 + 37 * Math.sin(angle))]
  })
  const track = points.length > 1 ? 'M' + points.map((point) => point.join(' ')).join(' L') + ' Z' : ''
  const style = {
    '--plate-size': Math.min(44, 204 / Math.max(1, clients.length)) + 'px',
    '--round-time': Math.max(3.6, clients.length * 1.2) + 's',
    '--track': track ? `path("${track}")` : undefined,
  } as CSSProperties
  return (
    <span className="artSync" style={style}>
      {track && (
        <svg viewBox="0 0 200 120">
          <path d={track} />
        </svg>
      )}
      {clients.map((c, i) => (
        <span
          key={c}
          style={{
            left: points[i]![0],
            top: track ? points[i]![1] : 60,
            animationDelay: i * 1.2 + 's',
          }}
        >
          <Logo index={every.indexOf(c)} />
        </span>
      ))}
      {track && <i />}
    </span>
  )
}

/** Pictures of a plant, drawn like Bit. Each letter is a pixel. */
const plant = [
  ['........', '........', '........', '........', '........', '...ss...', 'pppppppp', '.pppppp.'],
  ['........', '........', '........', '...l....', '...sl...', '...ss...', 'pppppppp', '.pppppp.'],
  ['........', '...l....', '.l.sll..', '.llsl...', '..ls....', '...ss...', 'pppppppp', '.pppppp.'],
  ['..ll.l..', '.lllsll.', 'll.sll.l', '.llsl.ll', '..lsll..', '...ss...', 'pppppppp', '.pppppp.'],
  ['.yll.ly.', 'lllsllll', 'llysllyl', '.llslyll', '..lsll..', '...ss...', 'pppppppp', '.pppppp.'],
]
/** Every session waters it. */
export function GrowArt() {
  return (
    <span className="artGrow">
      <svg viewBox="-1 -3 10 12" shapeRendering="crispEdges">
        {plant.map((rows, k) => (
          <g key={k} style={nth(k)}>
            {rows.flatMap((row, y) =>
              [...row].map(
                (p, x) =>
                  p !== '.' && (
                    <rect key={x + '-' + y} x={x} y={y} width="1.02" height="1.02" data-p={p} />
                  ),
              ),
            )}
          </g>
        ))}
      </svg>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} style={nth(i)} />
      ))}
    </span>
  )
}

/** Two notes that say the same become one, and an old one goes. */
export function CleanArt() {
  return (
    <span className="artClean">
      {[78, 96, 62, 96, 84].map((w, i) => (
        <i key={i} style={nth(i, { '--w': w + '%' })} />
      ))}
    </span>
  )
}

/** Books in a shelf, and only the one that is needed comes out. */
export function DemandArt() {
  return (
    <span className="artShelf">
      <u />
      {[34, 46, 38, 50, 42, 36, 48].map((tall, i) => (
        <i key={i} style={nth(i, { '--x': i - 3, '--tall': tall + 'px' })} />
      ))}
    </span>
  )
}

/** Many tools become one. */
export function FreeArt() {
  return (
    <span className="artFree">
      {Array.from({ length: 28 }, (_, i) => (
        <i key={i} style={nth(i, { '--x': (i % 7) - 3, '--y': Math.floor(i / 7) - 1.5 })} />
      ))}
      <b>$_</b>
    </span>
  )
}
