import type { Spot } from './physics'

/** Something on the screen, around its middle. A `minor` thing may lie below a `major` name. */
export type Area = Spot & { width: number; height: number; minor?: boolean }
/** A name and where it could be, the best place first. One that is out of view has no `x`. */
export type Name = { width: number; height: number; places: readonly Spot[]; major?: boolean }

const meet = (a: Area, b: Area) =>
  Math.abs(a.x - b.x) * 2 < a.width + b.width && Math.abs(a.y - b.y) * 2 < a.height + b.height

/**
 * Which of its places each name gets, or -1 where none is free. The first names are the most
 * important, and none of them lies on what is `taken`.
 */
export function legible(names: readonly Name[], taken: readonly Area[] = []) {
  const all = [...taken]
  return names.map(({ places, width, height, major }) => {
    const n = places.findIndex((p) => {
      const own = { ...p, width, height }
      return !Number.isNaN(p.x) && !all.some((other) => !(major && other.minor) && meet(other, own))
    })
    if (n >= 0) all.push({ ...places[n]!, width, height })
    return n
  })
}
