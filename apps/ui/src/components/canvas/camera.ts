export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Box = { left: number; top: number; right: number; bottom: number }
/** Where the map stands in its part of the window, and how large it is drawn. */
export type View = Point & { zoom: number }

/** A map keeps this distance from the edge. */
export const margin = 12
const least = 0.2,
  most = 2.5,
  /** This much of the map always stays in view, so nobody loses it. */
  hold = 90

export const between = (low: number, n: number, high: number) => Math.min(high, Math.max(low, n))

/** The ends between which one side of the map scrolls. They are the same when all of it fits. */
function ends(room: number, from: number, to: number): [number, number] {
  const low = room - margin - to,
    high = margin - from
  return low < high ? [low, high] : [(low + high) / 2, (low + high) / 2]
}
function axes(view: View, room: Size, map: Box) {
  const { zoom } = view
  return {
    x: ends(room.width, map.left * zoom, map.right * zoom),
    y: ends(room.height, map.top * zoom, map.bottom * zoom),
  }
}

/** The map in the middle, or as near to where it was as its size allows. */
export function settle(view: View, room: Size, map: Box): View {
  const { x, y } = axes(view, room, map)
  return { zoom: view.zoom, x: between(x[0], view.x, x[1]), y: between(y[0], view.y, y[1]) }
}

/** As it was. A map that fits stays in view as a whole, and one that does not has no gap below it. */
export function keep(view: View, room: Size, map: Box): View {
  const { zoom } = view
  const to = (at: number, room: number, from: number, end: number) => {
    const first = margin - from * zoom,
      last = room - margin - end * zoom
    return first < last ? between(first, at, last) : Math.max(last, at)
  }
  return {
    zoom,
    x: to(view.x, room.width, map.left, map.right),
    y: to(view.y, room.height, map.top, map.bottom),
  }
}

/** Scrolls. That ends where the map ends, but never takes back how far somebody has dragged it. */
export function scroll(view: View, room: Size, map: Box, by: Point): View {
  const { x, y } = axes(view, room, map)
  const to = (at: number, by: number, [low, high]: [number, number]) =>
    between(Math.min(low, at), at - by, Math.max(high, at))
  return { zoom: view.zoom, x: to(view.x, by.x, x), y: to(view.y, by.y, y) }
}

/** Dragged as far as somebody likes, but not out of view. */
export function drag(view: View, room: Size, map: Box, by: Point): View {
  const { zoom } = view
  return {
    zoom,
    x: between(hold - map.right * zoom, view.x + by.x, room.width - hold - map.left * zoom),
    y: between(hold - map.bottom * zoom, view.y + by.y, room.height - hold - map.top * zoom),
  }
}

/** Larger or smaller, around a point that stays where it is. */
export function zoomAt(view: View, at: Point, by: number): View {
  const zoom = between(least, view.zoom * by, most),
    grown = zoom / view.zoom
  return { zoom, x: at.x - (at.x - view.x) * grown, y: at.y - (at.y - view.y) * grown }
}

/** The zoom at which the map fits, up to `best`. */
export function fitting(room: Size, map: Box, best: number, lowest = least) {
  const wide = (room.width - 2 * margin) / Math.max(1, map.right - map.left),
    high = (room.height - 2 * margin) / Math.max(1, map.bottom - map.top)
  return { width: between(lowest, wide, best), all: between(lowest, Math.min(wide, high), best) }
}

/** The shortest way that brings a box into view. */
export function reveal(view: View, room: Size, box: Box): View {
  const by = (from: number, to: number, space: number) => {
    if (to - from > space - 2 * margin) return from > space - hold || to < hold ? margin - from : 0
    return from < margin ? margin - from : to > space - margin ? space - margin - to : 0
  }
  const { zoom } = view
  return {
    zoom,
    x: view.x + by(view.x + box.left * zoom, view.x + box.right * zoom, room.width),
    y: view.y + by(view.y + box.top * zoom, view.y + box.bottom * zoom, room.height),
  }
}
