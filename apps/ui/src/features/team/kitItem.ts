import type { TeamMember, View } from '@fledgent/contracts'

export type KitKind = 'skills' | 'servers'
export const rightLabel = { look: 'look', ask: 'askFirst', all: 'all' } as const

export const projectServers = (a: View) =>
  new Map((a.freehand?.routes ?? []).filter((r) => r.enabled).map((r) => [r.name, r]))
export const projectSkills = (a: View) =>
  new Map([...(a.kit?.skills ?? []), ...(a.policy.skills ?? [])].map((s) => [s.name, s.description]))

type ItemState = 'private' | 'off' | 'added' | 'inherited' | 'available'
export function itemState(member: TeamMember, kind: KitKind, name: string): ItemState {
  const part = member[kind]
  // A private procedure takes precedence over an installed skill with the same name.
  if (
    kind === 'skills' &&
    (Object.hasOwn(member.skills.texts, name) || Object.hasOwn(member.skills.packages ?? {}, name))
  )
    return 'private'
  if (kind === 'servers' && Object.hasOwn(member.servers.keys ?? {}, name)) return 'private'
  if (part.off.includes(name)) return 'off'
  if (part.own.includes(name)) return 'added'
  return part.project ? 'inherited' : 'available'
}

/** Both directions of assignment use the name checked by Freehand. Keep rights and locks intact. */
export function addKitItem(member: TeamMember, kind: KitKind, name: string, body?: string) {
  const state = itemState(member, kind, name)
  if (!name || state === 'private' || state === 'added') return member
  const part = member[kind]
  const selection = {
    own: part.own.includes(name) ? part.own : [...part.own, name],
    off: part.off.filter((x) => x !== name),
  }
  if (kind === 'servers') return { ...member, servers: { ...member.servers, ...selection } }
  const texts = member.skills.texts
  return {
    ...member,
    skills: { ...member.skills, ...selection, texts: body ? { ...texts, [name]: body } : texts },
  }
}

/** What was installed for this member alone and goes away with a change. Its files cannot be brought back. */
export function dropped(was: TeamMember, now: TeamMember) {
  const gone = (before: Record<string, string> = {}, after: Record<string, string> = {}) =>
    Object.keys(before).filter((name) => before[name] !== after[name])
  return [
    ...gone(was.skills.packages, now.skills.packages),
    ...gone(was.servers.keys, now.servers.keys),
  ]
}

/** Package files and server grants belong to the original member ID, including across Undo. */
export function copyProfile(m: TeamMember): TeamMember {
  const strip = (profile: NonNullable<TeamMember['base']>) => {
    const { packages, ...skills } = profile.skills
    const { keys, ...servers } = profile.servers
    if (packages) skills.own = skills.own.filter((id) => !Object.hasOwn(packages, id))
    if (keys) servers.own = servers.own.filter((id) => !Object.hasOwn(keys, id))
    return { ...profile, skills, servers }
  }
  return { ...m, ...strip(m), base: m.base && strip(m.base) }
}
