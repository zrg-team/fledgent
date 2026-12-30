import type { Client, Memory } from '@fledgent/contracts'

/** The memories that not every one of these clients knows, and who is missing some. */
export function apartOf(list: readonly Memory[] | undefined, who: readonly Client[]) {
  const lacks = (m: Memory) => who.filter((c) => !m.clients.includes(c)),
    apart = (list ?? []).filter((m) => lacks(m).length > 0)
  if (!apart.length) return undefined
  return { count: apart.length, without: who.filter((c) => apart.some((m) => lacks(m).includes(c))) }
}
export type Apart = NonNullable<ReturnType<typeof apartOf>>
