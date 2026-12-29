/** Something in a column, from top to bottom. */
export type Item = { top: number; height: number }
const middle = (i: Item) => i.top + i.height / 2

/**
 * A column in the order that somebody gave it. What was not there at that time keeps its turn, and
 * the others share the turns that are left.
 */
export function inOrder(ids: string[], order: readonly string[]): string[] {
  const known = new Set(order),
    here = new Set(ids),
    rest = order.filter((id) => here.has(id))
  return ids.map((id) => (known.has(id) ? rest.shift()! : id))
}

/**
 * The turn of the item at `at` while it is dragged to `top`. It takes the turn of another one as
 * soon as it covers half of it, so the two never change back and forth.
 */
export function turnOf(items: Item[], at: number, top: number): number {
  const bottom = top + items[at].height
  while (at > 0 && top < middle(items[at - 1])) at--
  while (at < items.length - 1 && bottom > middle(items[at + 1])) at++
  return at
}
/** The turn of something that comes from outside. */
export const turnFor = (items: Item[], { top, height }: Item) =>
  items.filter((i) => middle(i) < top + height / 2).length
