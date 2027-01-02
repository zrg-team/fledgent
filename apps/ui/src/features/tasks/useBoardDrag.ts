import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { above } from '../../lib/above'
import { unplaced } from './model'

type Drop = (from: string, to: string, task?: string, before?: string) => void
type Drag = ReturnType<typeof lift>

// Read final layout coordinates, independent of any in-flight animation of a neighbor.
function lift(
  board: HTMLElement,
  canvas: HTMLElement,
  handle: HTMLElement,
  startX: number,
  startY: number,
) {
  const origin = handle.closest<HTMLElement>('[data-column]')!
  const from = origin.dataset.column!
  const task = handle.dataset.card
  const source = task ? handle : origin
  const rect = source.getBoundingClientRect()
  const scale = window.devicePixelRatio
  const snap = (value: number) => Math.round(value * scale) / scale
  const lanes = [...board.querySelectorAll<HTMLElement>(':scope > [data-column]')]
  const first = lanes.indexOf(origin)
  const horizontal = getComputedStyle(board).flexDirection === 'row'
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const animations = new Map<HTMLElement, Animation>()
  const slot = document.createElement('div')
  slot.className = 'ftDropSlot'
  slot.style.height = rect.height + 'px'
  const ghost = document.createElement('div')
  ghost.className = 'ftDragGhost'
  ghost.inert = true
  ghost.setAttribute('aria-hidden', 'true')
  ghost.style.width = rect.width + 'px'
  ghost.style.height = rect.height + 'px'
  const copy = source.cloneNode(true) as HTMLElement
  for (const node of [copy, ...copy.querySelectorAll('[id],[data-card],[data-column]')]) {
    node.removeAttribute('id')
    node.removeAttribute('data-card')
    node.removeAttribute('data-column')
  }
  if (!task) {
    // The clone leaves the scroll container, so keep the header where it was grabbed.
    copy.querySelector('header')!.style.top = handle.getBoundingClientRect().top - rect.top + 'px'
  }
  ghost.append(copy)
  above().append(ghost)
  board.dataset.dragging = task ? 'card' : 'column'
  if (task) source.before(slot)
  source.dataset.lifted = task ? 'card' : 'column'

  const initialNext = task ? (source.nextElementSibling as HTMLElement | null) : null
  let next = initialNext
  let target = origin
  let valid = true
  const slots = lanes.map((lane) =>
    horizontal ? lane.offsetLeft + lane.offsetWidth / 2 : lane.offsetTop + lane.offsetHeight / 2,
  )
  function arrange(nodes: HTMLElement[], change: () => void) {
    if (reduce) return change()
    const positions = nodes.map((node) => node.getBoundingClientRect())
    for (const node of nodes) animations.get(node)?.cancel()
    change()
    const after = nodes.map((node) => node.getBoundingClientRect())
    nodes.forEach((node, i) => {
      const dx = positions[i].left - after[i].left,
        dy = positions[i].top - after[i].top
      if ((!dx && !dy) || after[i].bottom < 0 || after[i].top > innerHeight) return
      animations.set(
        node,
        node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: 145,
          easing: 'ease-out',
        }),
      )
    })
  }
  const cards = (lane: HTMLElement) =>
    [...lane.querySelectorAll<HTMLElement>(':scope > [data-card]')].filter((c) => c !== source)
  function preview(x: number, y: number) {
    const bounds = canvas.getBoundingClientRect()
    const inside = x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
    if (inside !== valid) {
      valid = inside
      board.toggleAttribute('data-outside', !inside)
      ghost.toggleAttribute('data-outside', !inside)
    }
    if (!valid) return
    const base = board.getBoundingClientRect()
    const point = horizontal ? x - base.left : y - base.top
    if (!task) {
      // Column hit regions stay in their original order while the lanes slide past.
      const center =
        point + (horizontal ? rect.left + rect.width / 2 - startX : rect.top + rect.height / 2 - startY)
      const at = slots.reduce(
        (best, mid, i) => (Math.abs(mid - center) < Math.abs(slots[best] - center) ? i : best),
        first,
      )
      const lane = lanes[Math.max(1, at)]
      if (lane === target) return
      const order = lanes.slice()
      order.splice(first, 1)
      order.splice(Math.max(1, at), 0, origin)
      arrange(
        lanes.filter((l) => l !== origin),
        () =>
          order.forEach((l, i) => {
            l.style.order = String(i)
          }),
      )
      target = lane
      return
    }
    const lane = lanes.find((l, i) => {
      const after = lanes[i + 1]
      if (!after) return true
      return (
        point <
        (horizontal
          ? l.offsetLeft + l.offsetWidth + after.offsetLeft
          : l.offsetTop + l.offsetHeight + after.offsetTop) /
          2
      )
    })!
    const matches = cards(lane)
    const localY = y - base.top - lane.offsetTop
    // Search by the laid-out centers so an animating card can't flip the gap back.
    let at = 0,
      end = matches.length
    while (at < end) {
      const mid = (at + end) >>> 1
      const card = matches[mid]
      if (localY < card.offsetTop + card.offsetHeight / 2 - 0.5) end = mid
      else at = mid + 1
    }
    const before = matches[at] ?? null
    if (target === lane && next === before) return
    const previous = target === lane ? matches : cards(target)
    const old = next ? previous.indexOf(next) : previous.length
    const moving =
      target === lane
        ? matches.slice(Math.min(old, at), Math.max(old, at))
        : [...previous.slice(old), ...matches.slice(at)]
    arrange(moving, () => lane.insertBefore(slot, before))
    target = lane
    next = before
  }
  return {
    horizontalColumn: !task && horizontal,
    move(x: number, y: number) {
      // Never center, clamp or ease the drag image. The point the user grabbed stays under the pointer.
      ghost.style.transform = `translate3d(${snap(rect.left + x - startX)}px, ${snap(rect.top + y - startY)}px, 0)`
    },
    preview,
    finish(commit: boolean, drop: Drop) {
      for (const animation of animations.values()) animation.cancel()
      for (const lane of lanes) lane.style.removeProperty('order')
      slot.remove()
      ghost.remove()
      delete board.dataset.outside
      delete board.dataset.dragging
      delete source.dataset.lifted
      if (commit && valid && (target !== origin || next !== initialNext)) {
        drop(from, target.dataset.column!, task, next?.dataset.card)
      }
    },
  }
}

export function useBoardDrag(drop: Drop) {
  const current = useRef(drop)
  current.current = drop
  const stop = useRef<() => void>(undefined)
  useEffect(() => () => stop.current?.(), [])
  return (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return
    const board = event.currentTarget
    const canvas = board.closest<HTMLElement>('.ftCanvas')
    const handle = event.target.closest<HTMLElement>('[data-card], .ftLane > header')
    if (!canvas || !handle || event.target.closest('header button, .ftQuickDelete, .ftCardFoot button')) return
    if (!handle.dataset.card && handle.parentElement?.dataset.column === unplaced.id) return
    stop.current?.()
    const controller = new AbortController()
    const listen = { signal: controller.signal, capture: true }
    const { pointerId, clientX, clientY } = event
    let x = clientX,
      y = clientY,
      frame = 0,
      drag: Drag | undefined
    const finish = (commit = false) => {
      stop.current = undefined
      controller.abort()
      cancelAnimationFrame(frame)
      drag?.finish(commit, current.current)
      if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId)
    }
    const cancel = () => finish()
    const draw = () => {
      frame = 0
      if (!board.isConnected || !handle.isConnected) return cancel()
      const r = canvas.getBoundingClientRect()
      const step = (p: number, lo: number, hi: number) => {
        const near = Math.min(p - lo, hi - p)
        if (near < 0 || near >= 48) return 0
        return Math.ceil(18 * (1 - near / 48) ** 2) * (p - lo < hi - p ? -1 : 1)
      }
      const { scrollLeft, scrollTop } = canvas
      const dx = step(x, r.left, r.right),
        dy = drag?.horizontalColumn ? 0 : step(y, r.top, r.bottom)
      if (dx || dy) canvas.scrollBy(dx, dy)
      drag?.preview(x, y)
      if (canvas.scrollLeft !== scrollLeft || canvas.scrollTop !== scrollTop)
        frame = requestAnimationFrame(draw)
    }
    const schedule = () => {
      if (drag && !frame) frame = requestAnimationFrame(draw)
    }
    stop.current = cancel
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointerId) return
        x = e.clientX
        y = e.clientY
        if (!drag) {
          if (Math.hypot(x - clientX, y - clientY) < 5) return
          board.setPointerCapture(pointerId)
          drag = lift(board, canvas, handle, clientX, clientY)
        }
        e.preventDefault()
        drag.move(x, y)
        schedule()
      },
      listen,
    )
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return
        drag?.preview(e.clientX, e.clientY)
        finish(true)
      },
      listen,
    )
    canvas.addEventListener('scroll', schedule, listen)
    window.addEventListener('pointercancel', cancel, listen)
    window.addEventListener('blur', cancel, { signal: controller.signal })
    window.addEventListener('resize', cancel, listen)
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
