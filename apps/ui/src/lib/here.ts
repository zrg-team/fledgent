import { clients, type Client, type View } from '@fledgent/contracts'

/**
 * The only place that knows which clients exist on this computer. Whatever lets somebody choose a
 * client asks here, and looks the way its place needs. `components/ClientPicker` is the usual look,
 * `lib/useClients.ts` has the same for a page without a project, and tests/here.test.mjs finds a list
 * that does not ask.
 */
type Found = Pick<View, 'available'>

/** Whether the program of this client was found. Until somebody has looked, each one counts as there. */
export const isHere = ({ available }: Found, c: Client) => !available || !!available[c]

/**
 * The clients that somebody can choose, in the order of the whole app. `also` are others that have to
 * stay in the list: the one that is chosen, and those that have left something to look at.
 */
export const clientsHere = (at: Found, also: readonly (Client | undefined)[] = []) =>
  clients.filter((c) => isHere(at, c) || also.includes(c))

/** The first of the wanted ones that is in the list, or else the first one there. */
export const preferred = (list: readonly Client[], ...wanted: (Client | undefined)[]) =>
  wanted.find((c) => c && list.includes(c)) ?? list[0]

/** Whether this client can be started for this project, and if not, why. */
export function startState(a: View, c: Client) {
  if (a.folderGone) return 'folderGone'
  if (!isHere(a, c)) return 'missing'
  return a.profiles[c].state === 'modified' ? 'modified' : 'ready'
}
/** Those that can start here right now. */
export const startable = (a: View) => clientsHere(a).filter((c) => startState(a, c) === 'ready')

/** Settings and new sessions agree on the fallback while a preferred client cannot start. */
export function defaultClients(a: View) {
  const ready = startable(a)
  return ready.length ? ready : clientsHere(a)
}

/** The client that a new session gets as long as nobody takes another. */
export const usualClient = (a: View) => preferred(defaultClients(a), a.client) ?? a.client

/** The clients that have sessions in one of these projects. They stay in lists of what was. */
export const worked = (agents: readonly Pick<View, 'scan'>[]) =>
  clients.filter((c) => agents.some((a) => a.scan.totals[c] > 0))
