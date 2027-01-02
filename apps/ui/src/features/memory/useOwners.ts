import type { Memory, MemoryMode, View } from '@fledgent/contracts'
import { useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useTeam } from '../team/store'
import { everyone, ownerOf } from './model'

export type Owners = {
  /** The name of each one, `everyone` first. Empty while nobody could have a note of its own. */
  names: ReadonlyMap<string, string>
  /** What the user has chosen as the color of a member. */
  colors: ReadonlyMap<string, string>
  /** What each one on the team may remember. */
  modes: ReadonlyMap<string, MemoryMode>
  /** Those that remember only together with everyone, in the memory of the project. */
  together: ReadonlySet<string>
}
const nobody: Owners = { names: new Map(), colors: new Map(), modes: new Map(), together: new Set() }

/**
 * Whose memories these are in one project: those of everyone, and of each member. Those without a note
 * are missing, except where somebody looks for them in the `whole` team.
 */
export function useOwners(list: readonly Memory[], project?: View, whole = false): Owners {
  const { t } = useI18n()
  const some = !!project && (whole || list.some((m) => m.member))
  const { members } = useTeam(some ? project.id : undefined)
  return useMemo(() => {
    const has = new Set(list.map(ownerOf))
    if (!some || (!members.length && !list.some((m) => m.member))) return nobody
    const here = members.filter((m) => whole || has.has(m.id)),
      // What somebody has noted stays when it leaves the team.
      gone = [...has].filter((id) => id !== everyone && !here.some((m) => m.id === id)).sort()
    return {
      names: new Map([
        [everyone, t('memory.everyone')],
        ...here.map((m) => [m.id, m.name] as const),
        ...gone.map((id) => [id, t('memory.formerMember')] as const),
      ]),
      colors: new Map(here.flatMap((m) => (m.look.main ? [[m.id, m.look.main] as const] : []))),
      modes: new Map(here.map((m) => [m.id, m.memory.mode])),
      together: new Set(
        here.filter((m) => m.memory.mode === 'project' && !has.has(m.id)).map((m) => m.id),
      ),
    }
  }, [some, whole, list, members, t])
}
/** Whose notes are the memory of this one. */
export const notesOf = (member: string, { together }: Owners) =>
  together.has(member) ? everyone : member
