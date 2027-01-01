import { useLayoutEffect, useRef } from 'react'
import type { CanvasBoard } from '../../components/canvas/board'

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
const gap = 13
/** The buttons in the corner of the map are below it. */
const foot = 60

/** Whether nothing on a map moves, so that the places of its nodes are right. */
export const isStill = (sheet: HTMLElement) => !('moving' in sheet.dataset || 'gliding' in sheet.dataset)

/** Tells once a picture when the map, its nodes or its room have another place or size. */
export function watchMap(board: CanvasBoard, sheet: HTMLElement, tell: () => void) {
  let frame = 0
  const queue = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      tell()
    })
  }
  const sizes = new ResizeObserver(queue)
  sizes.observe(sheet.closest('.mapRoom')!)
  const moves = new MutationObserver(queue)
  moves.observe(sheet, { attributes: true, attributeFilter: ['data-moving', 'data-gliding'] })
  const stop = board.trail(queue)
  queue()
  return {
    sizes,
    queue,
    stop() {
      sizes.disconnect()
      moves.disconnect()
      stop()
      cancelAnimationFrame(frame)
    },
  }
}

type Spot = { left: number; right: number; top: number; bottom: number }

/**
 * Keeps a popover at a node. The map may move or scale, so measure the node at rest and leave the
 * animation to the compositor. With `holds` it stays where it is while somebody uses it.
 */
export function useAnchor(
  board: CanvasBoard,
  id: string,
  { hidden, holds, shown }: { hidden?: boolean; holds?: boolean; shown?: () => void } = {},
) {
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(shown)
  useLayoutEffect(() => {
    const pop = ref.current,
      room = pop?.parentElement
    const sheet = room?.querySelector<HTMLElement>('.canvasSheet')
    if (!pop || !room || !sheet || hidden) return
    let spot: Spot | undefined
    /** Where the node is now, unless it moves or is somewhere else on the map. */
    const spotOf = (area: DOMRect): Spot | undefined => {
      const el = isStill(sheet) && sheet.querySelector(`[data-port="${CSS.escape(id)}"]`)
      if (!el) return undefined
      const node = el.getBoundingClientRect()
      const spot = {
        left: Math.max(0, node.left - area.left),
        right: Math.min(area.width, node.right - area.left),
        top: node.top - area.top,
        bottom: node.bottom - area.top,
      }
      const seen = spot.left < spot.right && spot.bottom > 0 && spot.top < area.height
      return seen ? spot : undefined
    }
    const position = () => {
      const area = room.getBoundingClientRect()
      // It never moves away under the pointer. Somebody who writes in it can see it all the time.
      const pointed = holds && !!spot && pop.matches(':hover')
      const used = pointed || (holds && !!spot && pop.contains(document.activeElement))
      const now = pointed ? spot : spotOf(area)
      if (!now && !used) {
        pop.style.visibility = 'hidden'
        return
      }
      const same = !now || (spot?.top === now.top && spot.left === now.left)
      spot = now ?? spot
      const at = spot!
      const { offsetWidth: w, offsetHeight: h } = pop
      const above = at.top - gap - 8,
        below = area.height - at.bottom - foot - gap
      const beside = (room: number) => room >= w + gap + 10
      const fits = {
        top: above >= h,
        bottom: below >= h,
        right: beside(area.width - at.right),
        left: beside(at.left),
      }
      const old = pop.dataset.side as keyof typeof fits | undefined
      const side =
        used && same && old
          ? old
          : ((['top', 'bottom', 'right', 'left'] as const).find((side) => fits[side]) ??
            (above > below ? 'top' : 'bottom'))
      const over = side === 'top' || side === 'bottom'
      const middle = over ? (at.left + at.right) / 2 : (at.top + at.bottom) / 2
      const x = over
        ? clamp(middle - w / 2, 10, area.width - w - 10)
        : side === 'right'
          ? at.right + gap
          : at.left - w - gap
      const y = clamp(
        side === 'top' ? at.top - h - gap : side === 'bottom' ? at.bottom + gap : middle - h / 2,
        8,
        Math.max(8, area.height - h - foot),
      )
      pop.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'
      pop.style.setProperty(
        '--tip',
        Math.round(over ? clamp(middle - x, 20, w - 20) : clamp(middle - y, 20, h - 20)) + 'px',
      )
      pop.dataset.side = side
      pop.style.visibility = 'visible'
      first.current?.()
      first.current = undefined
    }
    const { sizes, queue, stop } = watchMap(board, sheet, position)
    sizes.observe(pop)
    pop.addEventListener('pointerleave', queue)
    pop.addEventListener('focusout', queue)
    return () => {
      stop()
      pop.removeEventListener('pointerleave', queue)
      pop.removeEventListener('focusout', queue)
    }
  }, [board, id, hidden, holds])
  return ref
}
