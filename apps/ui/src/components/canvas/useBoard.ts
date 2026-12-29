import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Size } from './camera'
import { CanvasBoard } from './board'

/**
 * The map of a page. `name` is where the arrangement of its nodes is kept, so another name is
 * another map. A map whose nodes have set points has a `size`. On a `live` one they come and go by
 * themselves, and always keep apart.
 */
export function useBoard(name: string, size?: Size, live = false) {
  return useMemo(() => new CanvasBoard(name, size, live), [name, size, live])
}

/**
 * Connects the nodes of a map with each other. `chosen` is the node whose details are open, and
 * `content` is everything that can add, remove or move a node.
 */
export function usePorts(board: CanvasBoard, chosen: string, ...content: unknown[]) {
  const [hover, setHover] = useState(''),
    [focus, setFocus] = useState('')
  useLayoutEffect(() => board.update(chosen), [board, chosen, ...content])
  const links = useSyncExternalStore(board.follow, () => board.net)
  const active = hover || focus || chosen
  // Walk in each direction separately so highlighting one node never lights its siblings.
  function reach(dir: 'source' | 'target') {
    const ids = new Set(active.split('\n'))
    for (const id of ids)
      for (const l of links) if (l[dir] === id) ids.add(l[dir === 'source' ? 'target' : 'source'])
    return ids
  }
  const lit = new Set([...reach('source'), ...reach('target')])
  /** Somebody points at a node. The others step back for that time, but not while details are read. */
  const near = !!(hover || focus)
  /** `stands` are the nodes that light up instead, one on each line, for one that has no wires. */
  function port(id: string, to = '', stands = id) {
    return {
      'data-port': id,
      'data-out': to,
      'data-lit': lit.has(id),
      'data-chosen': id === chosen || undefined,
      onPointerEnter: () => setHover(stands),
      onPointerLeave: () => setHover(''),
      onFocus: () => setFocus(stands),
      onBlur: () => setFocus(''),
    }
  }
  return { active, lit, near, port }
}
export type Ports = ReturnType<typeof usePorts>
export type Port = Ports['port']
