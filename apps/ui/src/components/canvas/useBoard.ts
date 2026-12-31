import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { Size } from './camera'
import { CanvasBoard } from './board'

/**
 * The map of a page. `name` is where the arrangement of its nodes is kept, so another name is
 * another map. A map whose nodes have set points has a `size`. On a `live` one they come and go by
 * themselves, and always keep apart.
 */
export function useBoard(name: string, size?: Size, live = false, minWidth?: number) {
  return useMemo(() => new CanvasBoard(name, size, live, minWidth), [name, size, live, minWidth])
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

/**
 * The rows of a map, but those that nobody can see stay as they were. With sixty sessions at work five
 * are in view, and only these are drawn again. One that comes into view is there at once as it was, and
 * gets what is new when the map stands still.
 */
export function useAwake<T extends { id: string }>(
  board: CanvasBoard,
  rows: T[],
  ends: (row: T) => boolean,
) {
  const [asleep, set] = useState(board.asleep),
    last = useRef<{ rows: T[]; byId: Map<string, T> }>({ rows, byId: new Map() })
  useEffect(() => {
    const wake = () => startTransition(() => set(board.asleep))
    return board.follow(() => void board.whenStill(wake))
  }, [board])
  return useMemo(() => {
    const { byId, rows: before } = last.current
    const now = rows.map((row) => (asleep.has(row.id) && !ends(row) ? (byId.get(row.id) ?? row) : row))
    const same = now.length === before.length && now.every((row, i) => row === before[i])
    last.current = { rows: same ? before : now, byId: new Map(now.map((row) => [row.id, row])) }
    return last.current.rows
  }, [rows, asleep, ends])
}

/**
 * What a map shows. While it moves it stays as it was, and gets what is new when it stands still. What
 * somebody has done on it themselves must not go through here.
 */
export function useStill<T>(board: CanvasBoard, value: T): T {
  const [shown, show] = useState({ board, value })
  useEffect(() => board.whenStill(() => startTransition(() => show({ board, value }))), [board, value])
  // Another map has nothing to do with what this one has shown.
  return shown.board === board ? shown.value : value
}

/** The node under the pointer, for one that says something about it. */
export function useActive({ pointing }: CanvasBoard) {
  return useSyncExternalStore(pointing.follow, () => pointing.active)
}
