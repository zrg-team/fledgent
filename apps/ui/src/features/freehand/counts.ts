import {
  clientFacts,
  onDemand,
  usesFreehand,
  type Client,
  type KeptTask,
  type OnDemand,
  type View,
} from '@fledgent/contracts'
import type { Format } from '@fledgent/i18n'
import { toolCount } from '../../lib/toolCount'
import { modeOf, serverWay, type Way } from '../../lib/ways'

const named = (list: readonly { names: readonly string[] }[]) =>
  list.reduce((n, x) => n + x.names.length, 0)

/** The built-in tools that stay with a client. `strict` is a session that gets nothing from its settings. */
export function keptIn(client: Client, strict = false) {
  const { kept, skill } = clientFacts[client].freehand
  const all: readonly { task: KeptTask; names: readonly string[] }[] = kept
  return skill && !strict ? [...all, { task: 'skills' as const, names: [skill] }] : all
}
/** The built-in tools that a client offers its model on its own, and those left beside Bash. */
export function countTools(client: Client, strict = false) {
  const moved = named(clientFacts[client].freehand.replaced),
    stays = named(keptIn(client, strict))
  return { replaced: moved, kept: stays, before: moved + stays, after: 1 + stays }
}

/** `more` stands for tools of servers that nobody has counted yet. */
export type Amount = { count: number; more: boolean }
const plus = (x: Amount, y: Amount): Amount => ({ count: x.count + y.count, more: x.more || y.more })
const exactly = (count: number): Amount => ({ count, more: false })
/** None counted yet, although there are some: that is unknown, and not zero. */
export const unknown = ({ count, more }: Amount) => more && !count
export const amount = (fmt: Format, { count, more }: Amount) =>
  unknown({ count, more }) ? '?' : fmt.number(count) + (more ? '+' : '')

/** The tools of the servers that sessions of a client get in one of these ways. */
function fromServers(a: View, c: Client, mode: OnDemand, ways: Way[]) {
  let all = exactly(0)
  for (const r of a.freehand?.routes ?? []) {
    const way = serverWay(a, r, c, mode)
    if (!way || !ways.includes(way)) continue
    const count = toolCount(r)
    all = plus(all, { count: count ?? 0, more: count === undefined })
  }
  return all
}

/** The tools that Fledgent adds to look something up and to call a server, as in `engines/tools`. */
export const lookups = ['find', 'call']

/** The tools that a session of one client starts with, and where they come from. */
export type Session = {
  bash: boolean
  mode: OnDemand
  /** It has `find` and `call`. With Bash, one from before these were two features does that in Bash. */
  looksUp: boolean
  /** Of the client itself. */
  own: number
  /** From MCP servers that are there from the start. */
  direct: Amount
  /** From MCP servers that are looked up when needed. They are not among its tools. */
  later: Amount
  total: Amount
}
/** The same rules as in `clients/ways.rs` and `clients/supply.rs`. */
export function sessionOf(
  a: View,
  c: Client,
  { bash, mode }: { bash: boolean; mode: OnDemand } = { bash: usesFreehand(a), mode: modeOf(a, c) },
): Session {
  const { replaced, kept } = countTools(c, mode === 'chosen')
  const looksUp = mode !== 'off' && (!bash || mode === 'all'),
    own = kept + (bash ? 0 : replaced),
    direct = fromServers(a, c, mode, ['client', 'given']),
    later = fromServers(a, c, mode, ['demand'])
  const added = (bash ? 1 : 0) + (looksUp ? lookups.length : 0)
  return { bash, mode, looksUp, own, direct, later, total: plus(exactly(own + added), direct) }
}
/** The same session with both optimizations off. */
export const nativeSession = (a: View, c: Client) => sessionOf(a, c, { bash: false, mode: 'off' })

/** The project as it is with the switches as they stand now, also while one of them is being saved. */
export function withSwitches(a: View, demand: boolean, bash: boolean): View {
  const now = onDemand(a)
  if ((now !== 'off') === demand && usesFreehand(a) === bash) return a
  const mode = (now !== 'off') === demand ? now : demand ? 'all' : 'off'
  return { ...a, settings: { ...a.settings, onDemand: mode, freehand: bash } }
}
