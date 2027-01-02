import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { mac } from '../../lib/keys'
import { fileOf, folderOf } from '../preview/model'
import type { Item } from './useTreeActions'

export function dropFolder(item: Item, over: Item, copy: boolean) {
  const folder = over.folder ? over.path : folderOf(over.path)
  if (folder === item.path || folder.startsWith(item.path + '/')) return
  if (!copy && folder === folderOf(item.path)) return
  return folder
}

type Drag = { item: Item; x: number; y: number; folder?: string; copy: boolean }

/** Pointer capture also works in desktop windows that handle native file drops themselves. */
export function useTreeDrag(
  ref: RefObject<HTMLDivElement | null>,
  drop: (item: Item, folder: string, copy: boolean) => void,
) {
  const [drag, draw] = useState<Drag>()
  const cancel = useRef<() => void>(undefined)
  const moved = useRef(false)
  useEffect(() => () => cancel.current?.(), [])
  function start(e: PointerEvent, item: Item) {
    if (e.button !== 0 || !e.isPrimary || e.pointerType === 'touch') return
    moved.current = false
    const tree = ref.current!
    const side = tree.parentElement!
    const { clientX, clientY, pointerId } = e
    function target(event: globalThis.PointerEvent) {
      const { clientX: x, clientY: y } = event
      const copy = mac ? event.altKey : event.ctrlKey
      const element = document.elementFromPoint(x, y)
      const row = element?.closest<HTMLElement>('[role="treeitem"]')
      const over = {
        path: row?.dataset.treePath ?? row?.dataset.parent ?? '',
        folder: !row?.dataset.treePath || row.dataset.folder === 'true',
      }
      const folder = element && side.contains(element) ? dropFolder(item, over, copy) : undefined
      return { item, x, y, folder, copy }
    }
    function move(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      if (!moved.current && Math.hypot(event.clientX - clientX, event.clientY - clientY) < 5) return
      if (!moved.current) tree.setPointerCapture(pointerId)
      moved.current = true
      const next = target(event)
      const rect = tree.getBoundingClientRect()
      if (next.y < rect.top + 20) tree.scrollTop -= 14
      if (next.y > rect.bottom - 20) tree.scrollTop += 14
      draw(next)
    }
    function stop() {
      cancel.current = undefined
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', stop)
      if (tree.hasPointerCapture(pointerId)) tree.releasePointerCapture(pointerId)
      draw(undefined)
    }
    function end(event: globalThis.PointerEvent) {
      if (event.pointerId !== pointerId) return
      stop()
      if (!moved.current) return
      const { folder, copy } = target(event)
      if (folder !== undefined) drop(item, folder, copy)
    }
    function key(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        stop()
      }
    }
    cancel.current?.()
    cancel.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', stop)
  }
  const hint =
    drag &&
    createPortal(
      <span className="fileDragging" style={{ left: drag.x + 10, top: drag.y + 10 }}>
        {drag.folder === undefined ? '⊘ ' : drag.copy ? '+ ' : ''}
        {fileOf(drag.item.path)}
        {drag.folder !== undefined && ' → ' + (drag.folder || '/')}
      </span>,
      document.body,
    )
  return { start, moved, hint, folder: drag?.folder }
}
