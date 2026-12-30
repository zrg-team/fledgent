import type { Client, Mismatch, SyncLook, View } from '@fledgent/contracts'

export type Area = Mismatch['area']
const areas: Area[] = ['instructions', 'skills', 'servers']

/** Whether one of these clients does not have it, or has it otherwise than another one of them. */
function concerns(g: Mismatch, own: Client[]) {
  const isOwn = (c: Client) => own.includes(c)
  return lacking(g).some(isOwn) || g.sides.filter((s) => s.clients.some(isOwn)).length > 1
}
/** Who does not know it. A skill with a broken head is skipped by everybody who finds it. */
export const lacking = ({ state, sides, without }: Mismatch) =>
  state === 'unread' && !without.length ? sides.flatMap((s) => s.clients) : without

/** Something that counts no longer, because it is solved or because the user leaves it as it is. */
export type Settled = {
  id: string
  area: Area
  title: string
  /** How it is taken back. */
  by: 'solve' | 'leave'
  /** The clients are alike in it now. */
  alike: boolean
}

/** What the clients that work with the project do not have in common, and what of it is settled. */
export function sumUp({ gaps }: SyncLook, a: View, own: Client[]) {
  // Two files that say the same are no difference.
  const all = gaps.filter((g) => g.state !== 'copies' && concerns(g, own)),
    open = all.filter((g) => g.status === 'open')
  const settled = all
    .filter((g) => g.status !== 'open')
    .map(({ id, area, title, status }): Settled => {
      const solved = status === 'solved'
      // A server is only still in here when somebody has turned it off again.
      return { id, area, title, by: solved ? 'solve' : 'leave', alike: solved && area !== 'servers' }
    })
  // One that every client reaches is no difference any more, but it can still be taken back.
  for (const { id, area, side } of a.sync?.solved ?? []) {
    if (area !== 'servers' || gaps.some((g) => g.id === id)) continue
    const route = a.freehand?.routes?.find((r) => r.key === side && r.enabled)
    if (route) settled.push({ id, area, title: route.name, by: 'solve', alike: true })
  }
  const counts = areas.map((area) => ({ area, count: open.filter((g) => g.area === area).length }))
  return {
    open,
    settled,
    counts: counts.filter((x) => x.count > 0),
    /** The IDs of what nothing speaks against, so that one click solves all of it. */
    safe: open.filter((g) => g.safe).map((g) => g.id),
    /** Where nothing shows which side is right, and one rule can say it. */
    choice: open.filter((g) => g.choice).length,
  }
}
export type Sum = ReturnType<typeof sumUp>

/** The rule settles these by itself. A server starts a program, so people turn it on. */
const settlesItself = (g: Mismatch) => g.area !== 'servers' && (g.safe || g.choice)
/**
 * How much of what the clients are told is not the same for all of them. With `auto` it is only what
 * no rule may decide.
 */
export function driftOf(look: SyncLook | undefined, a: View, own: Client[], auto: boolean) {
  const open = look ? sumUp(look, a, own).open.filter((g) => !auto || !settlesItself(g)) : [],
    count = (area: Area) => open.filter((g) => g.area === area).length
  return { instructions: count('instructions'), skills: count('skills') }
}
export type Drift = ReturnType<typeof driftOf>
