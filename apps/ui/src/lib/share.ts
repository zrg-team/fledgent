type Plain = Record<string, unknown>
const isPlain = (x: unknown): x is Plain =>
  !!x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype
const idOf = (x: unknown) => (isPlain(x) ? x.id : undefined)

/** The old entry that says something about the same thing. One more at the start moves all others. */
function twins(old: unknown[]) {
  let byId: Map<unknown, unknown> | undefined
  return (x: unknown, i: number) => {
    const id = idOf(x)
    if (id === undefined || idOf(old[i]) === id) return old[i]
    byId ??= new Map(old.map((y) => [idOf(y), y]))
    return byId.get(id)
  }
}

/**
 * The new value, but with every part of the old one that still says the same. Each answer of the
 * background is made of new objects, although most of it has not changed. With this, React sees what
 * has, and draws only that. When nothing has changed it is the old value itself.
 */
export function share<T>(old: unknown, next: T): T
export function share(old: unknown, next: unknown): unknown {
  if (Object.is(old, next)) return old
  if (Array.isArray(old) && Array.isArray(next)) {
    const twin = twins(old),
      all = next.map((x, i) => share(twin(x, i), x))
    return all.length === old.length && all.every((x, i) => x === old[i]) ? old : all
  }
  if (!isPlain(old) || !isPlain(next)) return next
  const keys = Object.keys(next)
  let same = keys.length === Object.keys(old).length
  const all: Plain = {}
  for (const key of keys) {
    all[key] = share(old[key], next[key])
    same &&= key in old && all[key] === old[key]
  }
  return same ? old : all
}
