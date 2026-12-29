import type { Check, View } from '@fledgent/contracts'

/** All commands that are known: those the agent is told, and then those that only the sessions had. */
export function allCommands({ policy: { checks, automatic }, scan }: View): Check[] {
  const used = [...checks, ...automatic]
  // The last scan knows best how often each one passed.
  return [
    ...used.map((c) => scan.candidates.find((x) => x.id === c.id) ?? c),
    ...scan.candidates.filter((c) => !used.some((x) => x.id === c.id)),
  ]
}

/** `automatic` can change with the next scan. `pinned` stays until the user removes it. */
export function stateOf({ policy }: View, { id }: Check) {
  if (policy.automatic.some((c) => c.id === id)) return 'automatic'
  return policy.checks.some((c) => c.id === id) ? 'pinned' : 'outside'
}
