import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { CanvasBoard, Link } from '../../components/canvas/board'
import { pointsOf } from '../../components/canvas/route'
import { calm } from '../../lib/calm'

export type Flow = 'on' | 'back'
const trail = 5
const lap = 2600
/** Light waits this long for a wire that moves, because new light for every step would be slow. */
const settled = 90

/**
 * Light that runs along the wires of working agents. Only position and opacity change, and the slow
 * clock moves it, because this page can stay open all day.
 */
export function Lights({ board, flow }: { board: CanvasBoard; flow: (link: Link) => Flow | undefined }) {
  const links = useSyncExternalStore(board.follow, () => board.links)
  return (
    <div className="rnLights" aria-hidden="true">
      {links.map((link) => {
        const way = flow(link)
        return way && <Light key={link.source + '-' + link.target} link={link} way={way} />
      })}
    </div>
  )
}
function Light({ link, way }: { link: Link; way: Flow }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const path = pointsOf(link)
    if (way === 'back') path.reverse()
    const frames = path.map(({ x, y }, i) => ({
      transform: `translate(${x}px, ${y}px)`,
      opacity: i === 0 || i === path.length - 1 ? 0 : 1,
    }))
    let all: Animation[] = []
    const span = ref.current!
    const timer = window.setTimeout(() => {
      span.dataset.on = 'true'
      all = Array.from(span.children, (dot, i) => {
        const run = dot.animate(frames, { duration: lap, iterations: Infinity })
        // One clock for all, so a wire that is measured again does not start over.
        run.startTime = i * 34
        calm(run)
        return run
      })
    }, settled)
    return () => {
      clearTimeout(timer)
      delete span.dataset.on
      all.forEach((run) => run.cancel())
    }
  }, [link.d, way])
  return (
    <span ref={ref}>
      {Array.from({ length: trail }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  )
}
