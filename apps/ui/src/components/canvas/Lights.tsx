import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { calm } from '../../lib/calm'
import { keyOf, type CanvasBoard, type Link } from './board'
import { courseOf } from './route'

/** Which way something goes on a wire: from its source to its target, or back. */
export type Flow = 'on' | 'back'
/** `once` when the map opens, `shown` while somebody points at it, and else as long as something works. */
type Why = 'once' | 'shown' | 'works'

const laps: Record<Why, number> = { once: 900, shown: 1500, works: 2600 }
/** As long as the last light needs to arrive after a map has opened. */
const opening = 2600
/** Light waits this long for a wire that moves, because new light for every step would be slow. */
const settled = 90

/**
 * Light that runs along the wires. Each one is a single piece where only position and opacity change,
 * so the map below it is not drawn again. One that runs for as long as an agent works is moved by the
 * slow clock, because a page can stay open all day.
 */
export function Lights({
  board,
  flow,
}: {
  board: CanvasBoard
  flow?: (link: Link) => Flow | undefined
}) {
  const { pointing } = board
  const links = useSyncExternalStore(board.follow, () => board.net),
    lit = useSyncExternalStore(pointing.follow, () => pointing.lit)
  const [opens, setOpens] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setOpens(false), opening)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="wireLights" aria-hidden="true">
      {links.map((link) => {
        const way = flow?.(link),
          shown = lit.has(link.source) && lit.has(link.target)
        if (pointing.filtered && !shown) return null
        const why = way ? 'works' : shown ? 'shown' : opens && !link.planned ? 'once' : undefined
        return why && <Light key={keyOf(link) + why + way} name={keyOf(link)} {...{ board, why, way }} />
      })}
    </div>
  )
}

function Light({ board, name, why, way }: { board: CanvasBoard; name: string; why: Why; way?: Flow }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let run: Animation | undefined,
      timer = 0,
      d = '',
      /** It goes on where it was after its wire was measured again. */
      started: CSSNumberish | null = null
    function begin() {
      const light = ref.current,
        link = board.links.get(name)
      // A delayed light can outlive its wire when a search folds tasks or changes the trace.
      if (!light || !link) return
      const { stops, long } = courseOf(link, way === 'back')
      const frames = stops.map(({ x, y, turn, offset }, i) => ({
        offset,
        transform: `translate(${x}px, ${y}px) rotate(${turn}rad)`,
        opacity: i === 0 || i === stops.length - 1 ? 0 : 1,
      }))
      // The faster it is, the longer its tail.
      light.style.setProperty('--tail', Math.min(36, Math.max(9, long * 0.08)) + 'px')
      const once = why === 'once'
      run = light.animate(frames, {
        duration: laps[why],
        iterations: once ? 1 : Infinity,
        // From left to right, as the map is read.
        delay: once ? 200 + link.from.x * 0.9 : 0,
      })
      if (once) return
      run.startTime = started ??= document.timeline.currentTime
      calm(run, why === 'works' ? 'crowd' : undefined)
    }
    function look(changed?: ReadonlySet<string>) {
      if (changed && !changed.has(name)) return
      const link = board.links.get(name),
        now = link && board.inView(link) ? link.d : ''
      if (now === d) return
      const moved = !!d
      d = now
      run?.cancel()
      clearTimeout(timer)
      if (!d) return
      if (!moved && why !== 'works') begin()
      else if (why !== 'once') timer = window.setTimeout(begin, settled)
    }
    look()
    const leave = board.trail(look)
    return () => {
      leave()
      clearTimeout(timer)
      run?.cancel()
    }
  }, [board, name, why, way])
  return <i ref={ref} />
}
