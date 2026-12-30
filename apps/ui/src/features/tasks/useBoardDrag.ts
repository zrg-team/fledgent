import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { above } from '../../lib/above'
import { unplaced } from './model'

type Drop = (from: string, to: string, task?: string) => void

// Handle movement inside the webview without turning a card into an OS file drag.
// Until the pointer travels a few pixels, the card is still an ordinary button.
export function useBoardDrag(drop: Drop) {
  const current = useRef(drop)
  current.current = drop
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])
  return (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return
    const board = event.currentTarget
    const canvas = board.closest<HTMLElement>('.ftCanvas')
    const source = event.target.closest<HTMLElement>('[data-card], .ftLane > header')
    if (!canvas || !source || event.target.closest('header button, .ftCardFoot button')) return
    const origin = source.closest<HTMLElement>('[data-column]')!
    const from = origin.dataset.column!
    const task = source.dataset.card
    if (!task && from === unplaced.id) return

    stop.current?.()
    const controller = new AbortController()
    const listen = { signal: controller.signal, capture: true }
    const { pointerId, clientX, clientY } = event
    let x = clientX,
      y = clientY,
      frame = 0
    let ghost: HTMLElement | undefined, target: HTMLElement | undefined
    function aim() {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-column]')
      const valid =
        hit && board.contains(hit) && hit !== origin && (task || hit.dataset.column !== unplaced.id)
      const next = valid ? hit : undefined
      if (next === target) return
      if (target) delete target.dataset.drop
      target = next
      if (target)
        target.dataset.drop = task
          ? 'task'
          : origin.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING
            ? 'after'
            : 'before'
    }
    function scroll() {
      frame = 0
      if (!board.isConnected) return cancel()
      const r = canvas!.getBoundingClientRect()
      const step = (p: number, low: number, high: number) =>
        p < low + 36 ? -14 : p > high - 36 ? 14 : 0
      const dx = step(x, r.left, r.right),
        dy = step(y, r.top, r.bottom)
      if (!dx && !dy) return
      const { scrollLeft, scrollTop } = canvas!
      canvas!.scrollBy(dx, dy)
      if (canvas!.scrollLeft !== scrollLeft || canvas!.scrollTop !== scrollTop) {
        aim()
        frame = requestAnimationFrame(scroll)
      }
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!ghost) {
        if (Math.hypot(x - clientX, y - clientY) < 5) return
        board.setPointerCapture(pointerId)
        ghost = document.createElement('div')
        ghost.className = 'ftDragGhost cut'
        ghost.textContent = source!.querySelector(task ? 'strong' : '.cut')?.textContent ?? ''
        ghost.setAttribute('aria-hidden', 'true')
        above().appendChild(ghost)
        source!.dataset.dragging = 'true'
        board.dataset.dragging = task ? 'card' : 'column'
      }
      e.preventDefault()
      ghost.style.transform =
        'translate(' +
        Math.min(x + 12, innerWidth - ghost.offsetWidth - 8) +
        'px,' +
        Math.min(y + 14, innerHeight - ghost.offsetHeight - 8) +
        'px)'
      aim()
      if (!frame) frame = requestAnimationFrame(scroll)
    }
    function cancel() {
      stop.current = undefined
      controller.abort()
      cancelAnimationFrame(frame)
      ghost?.remove()
      delete board.dataset.dragging
      delete source!.dataset.dragging
      if (target) delete target.dataset.drop
      if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId)
    }
    function release(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      if (ghost) {
        x = e.clientX
        y = e.clientY
        aim()
      }
      const to = target?.dataset.column
      cancel()
      if (to) current.current(from, to, task)
    }
    stop.current = cancel
    window.addEventListener('pointermove', move, listen)
    window.addEventListener('pointerup', release, listen)
    window.addEventListener('pointercancel', cancel, listen)
    window.addEventListener('blur', cancel, { signal: controller.signal })
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          cancel()
        }
      },
      listen,
    )
  }
}
