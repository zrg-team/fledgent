import type { Memory, MemoryMode, View } from '@fledgent/contracts'
import { useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useTeam } from '../team/store'
import { everyone, ownerOf } from './model'

export type Owners = {
  /** The name of each one, `everyone` first as the project. Empty while nobody could have own notes. */
  names: ReadonlyMap<string, string>
  /** What the user has chosen as the color of a member. */
  colors: ReadonlyMap<string, string>
  /** What each one on the team may remember. */
  modes: ReadonlyMap<string, MemoryMode>
  /** Those that remember only together with everyone, in the memory of the project. */
  together: ReadonlySet<string>
}
const nobody: Owners = { names: new Map(), colors: new Map(), modes: new Map(), together: new Set() }

/** Whose memories these are in one project: those of everyone, and of each member of its team. */
export function useOwners(list: readonly Memory[], project?: View): Owners {
  const { t } = useI18n()
  const { members } = useTeam(project?.id)
  return useMemo(() => {
    const has = new Set(list.map(ownerOf))
    if (!project || (!members.length && !list.some((m) => m.member))) return nobody
    // What somebody has noted stays when it leaves the team.
    const gone = [...has].filter((id) => id !== everyone && !members.some((m) => m.id === id)).sort()
    return {
      names: new Map([
        [everyone, project.name],
        ...members.map((m) => [m.id, m.name] as const),
        ...gone.map((id) => [id, t('memory.formerMember')] as const),
      ]),
      colors: new Map(members.flatMap((m) => (m.look.main ? [[m.id, m.look.main] as const] : []))),
      modes: new Map(members.map((m) => [m.id, m.memory.mode])),
      together: new Set(
        members.filter((m) => m.memory.mode === 'project' && !has.has(m.id)).map((m) => m.id),
      ),
    }
  }, [project?.id, project?.name, list, members, t])
}
/** Whose notes are the memory of these. */
export const notesOf = (ids: readonly string[], { together }: Owners) => [
  ...new Set(ids.map((id) => (together.has(id) ? everyone : id))),
]
