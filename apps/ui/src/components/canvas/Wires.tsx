import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { keyOf, type CanvasBoard } from './board'

/** A line that stays where it is does not have to be drawn again. */
function set(el: Element, name: string, to: string) {
  if (el.getAttribute(name) !== to) el.setAttribute(name, to)
}

/**
 * The lines between the nodes of a map. Those on the highlighted path are drawn once more above the
 * others, which step back together as one picture. Which wires there are is up to React. Where they run
 * is not: that changes with every step of a drag, so it is set right on the lines.
 */
export function Wires({ board }: { board: CanvasBoard }) {
  const { pointing } = board
  const links = useSyncExternalStore(board.follow, () => board.net),
    gone = useSyncExternalStore(board.follow, () => board.gone),
    lit = useSyncExternalStore(pointing.follow, () => pointing.lit)
  const all = useRef<SVGSVGElement>(null),
    above = useRef<SVGSVGElement>(null)
  /** The pieces of each wire. To look for them again would be slow while nodes move. */
  const lines = useRef(new Map<string, Element[]>())
  const place = useCallback(
    (changed?: ReadonlySet<string>) => {
      for (const name of changed ?? lines.current.keys()) {
        const link = board.links.get(name)
        if (!link) continue
        for (const line of lines.current.get(name) ?? []) {
          const end = line.getAttribute('data-end')
          if (!end) set(line, 'd', link.d)
          else {
            const { x, y } = end === 'from' ? link.from : link.to
            set(line, 'cx', '' + x)
            set(line, 'cy', '' + y)
          }
        }
      }
    },
    [board],
  )
  useLayoutEffect(() => board.trail(place), [board, place])
  useLayoutEffect(() => {
    const found = new Map<string, Element[]>()
    for (const svg of [all.current, above.current])
      for (const line of svg?.querySelectorAll('[data-wire]') ?? []) {
        const name = line.getAttribute('data-wire')!
        found.set(name, [...(found.get(name) ?? []), line])
      }
    lines.current = found
    place()
  }, [place, links, lit])

  const shown = links.filter((l) => lit.has(l.source) && lit.has(l.target))
  return (
    <>
      <svg
        className="wires"
        ref={all}
        data-back={lit.size > 0 || undefined}
        aria-hidden="true"
        width="100%"
        height="100%"
      >
        {gone.map((l) => (
          <g key={'gone ' + keyOf(l)} data-planned={l.planned} data-gone>
            <path d={l.d} />
          </g>
        ))}
        {links.map((l) => (
          <g key={keyOf(l)} data-planned={l.planned} data-fresh={l.fresh || undefined}>
            <path data-wire={keyOf(l)} pathLength={l.fresh && !l.planned ? 1 : undefined} />
          </g>
        ))}
      </svg>
      {/* Always there. With a new picture on the map, all of its nodes would be laid out again. */}
      <svg className="wires isLit" ref={above} aria-hidden="true" width="100%" height="100%">
        {shown.map((l) => (
          <g key={keyOf(l)} data-planned={l.planned}>
            <path data-wire={keyOf(l)} />
            <circle data-wire={keyOf(l)} data-end="from" r="2.6" />
            <circle data-wire={keyOf(l)} data-end="to" r="2.6" />
          </g>
        ))}
      </svg>
    </>
  )
}
