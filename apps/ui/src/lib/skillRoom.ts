import { maxSkills021, type View } from '@fledgent/contracts'

/**
 * How many skills can be added while a copy of Fledgent 0.21.0 may still be open. It refuses the whole
 * list of projects when one of them has more. There is no such limit once the user has agreed to more,
 * or when the project has more already.
 */
export function oldRoom({ settings, policy }: Pick<View, 'settings' | 'policy'>) {
  const left = maxSkills021 - (policy.skills?.length ?? 0)
  return settings.allowMoreSkills || left < 0 ? Infinity : left
}
