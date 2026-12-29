import type { Point } from './camera'

/**
 * Where somebody has put the nodes, the last one on top. `x` is a part of the width of the map, so
 * a narrower window keeps the arrangement. `y` counts from the middle of the first screen.
 */
export type Places = ReadonlyMap<string, Point>

const prefix = 'fledgent.places.'
/** Sessions come and go. Their places are forgotten, the oldest first. */
const kept = 80

export function readPlaces(map: string): Places {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(prefix + map) ?? '[]')
    if (!Array.isArray(saved)) return new Map()
    return new Map(
      saved.flatMap((row) => {
        const [id, x, y] = Array.isArray(row) ? row : []
        return typeof id === 'string' && Number.isFinite(x) && Number.isFinite(y)
          ? [[id, { x, y }] as const]
          : []
      }),
    )
  } catch {
    return new Map()
  }
}

export function savePlaces(map: string, places: Places) {
  try {
    const rows = [...places].slice(-kept).map(([id, { x, y }]) => [id, +x.toFixed(4), Math.round(y)])
    if (rows.length) localStorage.setItem(prefix + map, JSON.stringify(rows))
    else localStorage.removeItem(prefix + map)
  } catch {
    // Then the arrangement only holds until the window closes.
  }
}

const turns = 'fledgent.order.'
/** The turns in the columns of a map where nodes come and go. */
export function readOrder(map: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(turns + map) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}
export function saveOrder(map: string, order: readonly string[]) {
  try {
    if (order.length) localStorage.setItem(turns + map, JSON.stringify(order.slice(-kept)))
    else localStorage.removeItem(turns + map)
  } catch {
    // As above.
  }
}
