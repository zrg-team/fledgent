import type {
  AgentTerminal,
  Client,
  ElsewhereSession,
  StoredSession,
  TeamSessions,
} from '@fledgent/contracts'
import { inOrder, outsideMood } from '../terminals/list'
import { keyOf, moodOf, nameOf, type Mood } from '../terminals/model'

/** A session in which a member works or has worked. */
export type MemberSession = {
  id: string
  title?: string
  /** The last thing that was asked. It tells sessions with the same title apart. */
  asked?: string
  client: Client
  mood: Mood
  /** Since when it is like this, or when it was last used. */
  at: number
  /** The terminal or the run that shows it. Without one it is on the disk or in another window. */
  terminal?: string
  stored?: StoredSession
  /** It is the answer to a question for the team. */
  answer?: boolean
}
/** With `all` its page has the list of all sessions of the member, too. */
export type OpenSession = (member: string, s: MemberSession, all?: boolean) => void
/** `total` also counts those that are not in `list`, because one member can have hundreds. */
export type Sessions = Record<string, { total: number; list: MemberSession[] }>

const over: Mood[] = ['ended', 'stopped', 'failed']
export const goesOn = (s: MemberSession) => !over.includes(s.mood)
export const works = (s: MemberSession) => s.mood === 'working' || s.mood === 'starting'
/** What the colors of a line depend on. */
export const stateOf = (s: MemberSession) =>
  s.mood === 'waiting' ? 'waiting' : works(s) ? 'working' : undefined
/** The same order as in Sessions. */
const place = (s: MemberSession) => (s.mood === 'waiting' ? 0 : works(s) ? 1 : goesOn(s) ? 2 : 3)

/** How many need the user, but are not among the first few. */
export const askLater = (all: MemberSession[], few: MemberSession[]) =>
  all.filter((s) => s.mood === 'waiting' && !few.includes(s)).length

/**
 * The first few. What is over is there only once: the same request sent again, and all the answers to
 * questions for the team, would leave no room for anything else.
 */
export function fewOf(list: MemberSession[], room: number) {
  const seen = new Set<string>()
  const few: MemberSession[] = []
  for (const s of list) {
    if (few.length === room) break
    const what = s.answer ? '' : s.title?.trim().toLowerCase() || s.id
    if (!goesOn(s) && seen.has(what)) continue
    seen.add(what)
    few.push(s)
  }
  return few
}

/** The sessions of each member of a project: what goes on, and then what is over, newest first. */
export function sessionsOf(
  project: string,
  here: AgentTerminal[],
  outside: ElsewhereSession[],
  stored: TeamSessions,
): Sessions {
  const found: [member: string, key: string, s: MemberSession][] = []
  for (const x of inOrder(here)) {
    if (!x.member || x.agent !== project) continue
    const key = x.resume ? keyOf({ client: x.client, key: x.resume }) : x.id
    const s = {
      ...{ id: x.id, terminal: x.id, client: x.client, mood: moodOf(x) },
      ...{ title: nameOf(x), asked: x.look?.prompt ?? undefined },
      ...{ at: x.ended?.at ?? (x.look?.since || x.since), answer: !!x.run },
    }
    found.push([x.member, key, s])
  }
  const away = new Map(outside.map((x) => [keyOf(x), x]))
  const onDisk = (s: StoredSession): MemberSession => {
    const x = away.get(keyOf(s))
    return {
      ...{ id: s.id, stored: s, client: s.client, at: x?.since ?? s.used },
      ...{ title: s.title ?? s.prompt ?? undefined, asked: s.prompt ?? undefined },
      mood: x ? outsideMood(x) : s.runs ? 'open' : 'ended',
    }
  }
  const all: Sessions = {}
  for (const [member, { total, list }] of Object.entries(stored)) {
    all[member] = { total, list: [] }
    for (const s of list) found.push([member, keyOf(s), onDisk(s)])
  }
  found.sort(([, , a], [, , b]) => place(a) - place(b) || (goesOn(a) ? 0 : b.at - a.at))
  // One that was closed and opened again has two terminals, and can be on the disk as well.
  const seen = new Set<string>()
  for (const [member, key, s] of found) {
    const of = (all[member] ??= { total: 0, list: [] })
    const again = seen.has(key)
    if (s.terminal && !again) of.total++
    if (!s.terminal && again) of.total--
    if (!again) of.list.push(s)
    seen.add(key)
  }
  return all
}
