import {
  clientFacts,
  loadsOnDemand,
  maxSkillNames,
  onDemand,
  skillNameRoom,
  type Client,
  type InstalledSkill,
  type Kit,
  type OnDemand,
  type Route,
  type View,
} from '@fledgent/contracts'

/**
 * How a session of one client gets a server or a skill: when it needs it, from the client itself, from
 * Fledgent at its start, or not at all. One that is `bound` only works on demand, so it waits.
 */
export type Way = 'demand' | 'client' | 'given' | 'bound' | 'off'

/** A client that does not allow the server of Fledgent has to load everything itself. */
export const refuses = (a: View, c: Client) => !!a.freehand?.refusing?.includes(c)
export const modeOf = (a: View, c: Client): OnDemand =>
  onDemand(a) === 'all' && refuses(a, c) ? 'off' : onDemand(a)

/**
 * Its client starts it, as long as a session is not told otherwise. A project from before these were two
 * features says nothing about it, and then only one with a problem stays out.
 */
const starts = (r: Route) => r.used ?? (!!r.native || !r.issue)
/** Nothing when the sessions of this client have nothing to do with the server. */
export function serverWay(a: View, r: Route, c: Client, mode = modeOf(a, c)): Way | undefined {
  if (r.issue && r.enabled) return
  // A project that only gets what everybody shares knows this about one server: the browser of a client.
  if (r.origin === c && (mode !== 'chosen' || r.used !== undefined)) {
    if (!starts(r)) return r.used === false ? 'off' : undefined
    return mode === 'all' && !r.native ? 'demand' : 'client'
  }
  if (!r.enabled) return
  if (mode === 'chosen') return 'demand'
  // It has the same one in its own settings.
  if (r.twins?.includes(c)) return
  return mode === 'all' ? 'demand' : r.bound ? 'bound' : 'given'
}
/** Some session of the project can use it. Whether a client starts one from the repo, only it knows. */
export const inUse = (r: Route) => r.enabled || r.used === true

function fits(rule: string, name: string) {
  const [start, ...more] = rule.split('*')
  return more.length ? name.startsWith(start!) : rule === name
}
export const usesSkill = (a: View, s: InstalledSkill) => !a.unusedSkills?.includes(s.name)
/** The skills of a client that its sessions read on demand. A command line has no room for endless names. */
function onItsOwn(a: View, kit: Kit, c: Client) {
  let room = maxSkillNames
  const rules = a.freehand?.ownSkills?.[c] ?? []
  const found = kit.skills
    .filter((s) => s.scope !== 'learned' && s.clients.includes(c) && usesSkill(a, s))
    .sort((x, y) => (x.name < y.name ? -1 : 1))
    .filter((s) => {
      const size = s.name.length + skillNameRoom
      if (!s.plain || rules.some((rule) => fits(rule, s.name)) || size > room) return false
      room -= size
      return true
    })
  return new Set(found.map((s) => s.id))
}
/** How each skill gets into the sessions of a client. The others are not for this client. */
export function skillWays(a: View, kit: Kit, c: Client) {
  const mode = modeOf(a, c),
    ways = new Map<string, Way>(),
    // One that reads them on demand by itself goes on with it.
    own = mode === 'all' && !clientFacts[c].readsSkills ? onItsOwn(a, kit, c) : undefined
  for (const s of kit.skills) {
    // Those from sessions are part of what every session is told.
    if (s.scope === 'learned') ways.set(s.id, mode === 'off' ? 'given' : 'demand')
    else if (s.clients.includes(c))
      ways.set(
        s.id,
        !usesSkill(a, s) ? 'off' : mode === 'chosen' || own?.has(s.id) ? 'demand' : 'client',
      )
  }
  return ways
}
export const count = (ways: Iterable<Way | undefined>) => {
  const n = { demand: 0, client: 0, given: 0, bound: 0, off: 0 }
  for (const way of ways) if (way) n[way]++
  return n
}
/** What the sessions of one client get. */
export function supplyOf(a: View, kit: Kit, c: Client) {
  const servers = count((a.freehand?.routes ?? []).map((r) => serverWay(a, r, c))),
    skills = count(skillWays(a, kit, c).values())
  return { servers, skills }
}
/** Only the servers that somebody has turned on for all clients are in its sessions. */
export const sharesOnly = (a: View) => loadsOnDemand(a) && onDemand(a) === 'chosen'
