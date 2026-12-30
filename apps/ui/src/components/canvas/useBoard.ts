import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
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
 * Names a node, and those that its wires lead to. `stands` are the nodes that light up instead, one on
 * each line, for one that has no wires.
 */
export function port(id: string, to = '', stands = id) {
  return {
    'data-port': id,
    'data-out': to,
    'data-stands': stands === id ? undefined : stands,
  }
}
export type Port = typeof port

/**
 * Connects the nodes of a map with each other. `chosen` is the node whose details are open, and
 * `content` is everything that can add, remove or move a node.
 */
export function usePorts(board: CanvasBoard, chosen: string, ...content: unknown[]): Port {
  useLayoutEffect(() => board.update(chosen), [board, chosen, ...content])
  return port
}

/** The node under the pointer, for one that says something about it. */
export function useActive({ pointing }: CanvasBoard) {
  return useSyncExternalStore(pointing.follow, () => pointing.active)
}
