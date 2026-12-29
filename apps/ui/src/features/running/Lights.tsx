import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { CanvasBoard, Link } from '../../components/canvas/board'
import { courseOf } from '../../components/canvas/route'
import { calm } from '../../lib/calm'

export type Flow = 'on' | 'back'
const lap = 2600
/** Light waits this long for a wire that moves, because new light for every step would be slow. */
const settled = 90

/**
 * Light that runs along the wires of working agents. Each one is a single piece where only position
 * and opacity change, and the slow clock moves it, because this page can stay open all day.
 */
export function Lights({ board, flow }: { board: CanvasBoard; flow: (link: Link) => Flow | undefined }) {
  const links = useSyncExternalStore(board.follow, () => board.links)
  return (
    <div className="rnLights" aria-hidden="true">
      {links.map((link) => {
        const way = flow(link)
        return way && <Light key={link.source + '-' + link.target + way} link={link} way={way} />
      })}
    </div>
  )
}
function Light({ link, way }: { link: Link; way: Flow }) {
  const ref = useRef<HTMLElement>(null),
    /** It goes on where it was after its wire was measured again. */
    started = useRef<CSSNumberish | null>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let run: Animation | undefined
    const timer = window.setTimeout(() => {
      const light = ref.current!,
        { stops, long } = courseOf(link, way === 'back')
      const frames = stops.map(({ x, y, turn }, i) => ({
        transform: `translate(${x}px, ${y}px) rotate(${turn}rad)`,
        opacity: i === 0 || i === stops.length - 1 ? 0 : 1,
      }))
      // The faster it is, the longer its tail.
      light.style.setProperty('--tail', Math.min(36, Math.max(9, long * 0.08)) + 'px')
      run = light.animate(frames, { duration: lap, iterations: Infinity })
      run.startTime = started.current ??= document.timeline.currentTime
      calm(run, 'crowd')
    }, settled)
    return () => {
      clearTimeout(timer)
      run?.cancel()
    }
  }, [link.d, way])
  return <i ref={ref} />
}
