import type { TeamMember } from '@fledgent/contracts'

/** Task files contain names. Resolve them only within this project, in the order chosen by the user. */
export function assignedMember(owners: string[], members: TeamMember[]) {
  for (const name of owners) {
    const key = name.toLowerCase()
    const match = members.find((member) => member.name.toLowerCase() === key)
    if (match) return match
  }
  return undefined
}
