import { type Snapshot, type View, clients, loadsOnDemand } from '@fledgent/contracts'

export function total(a: View) {
  return clients.reduce((t, k) => t + a.scan.totals[k], 0)
}

export function used(a: View) {
  const p = a.policy
  return p.checks.length + p.automatic.length + p.rules.length + (p.skills?.length || 0)
}

/** The clients whose program was found on this computer. Sample data has all of them. */
export function onComputer({ available }: View) {
  return clients.filter((c) => !available || available[c])
}

/** The clients that start with what the project knows. */
export const connected = (a: View) => clients.filter((c) => a.profiles[c].state !== 'absent')

/** The clients that have this agent's profile. */
export function installed(a: View) {
  return clients.filter((c) => a.profiles[c].state === 'ready')
}

/** Sessions of this agent call servers with protected keys, and the vault is still locked. */
export const needsVault = ({ vault }: Snapshot, a: View) =>
  loadsOnDemand(a) && !vault?.unlocked && !!a.freehand?.routes?.some((r) => r.locked && r.enabled)

/** Whether this agent learns by itself. It waits while its background process is not running. */
export function learnState({ grow, awake }: Pick<View, 'grow' | 'awake'>) {
  if (!grow?.sessions && !grow?.documents) return 'off'
  return awake ? 'on' : 'waiting'
}
