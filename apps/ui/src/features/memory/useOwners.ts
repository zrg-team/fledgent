import type { Memory, View } from '@fledgent/contracts'
import { useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useTeam } from '../team/store'
import { everyone, ownerOf } from './model'

export type Owners = {
  /** The name of each one, `everyone` first. Empty while no member has a note of its own. */
  names: ReadonlyMap<string, string>
  /** What the user has chosen as the color of a member. */
  colors: ReadonlyMap<string, string>
}
const nobody: Owners = { names: new Map(), colors: new Map() }

/** Whose memories these are in one project: those of everyone, and of each member that has its own. */
export function useOwners(list: readonly Memory[], project?: View): Owners {
  const { t } = useI18n()
  const some = !!project && list.some((m) => m.member)
  const { members } = useTeam(some ? project.id : undefined)
  return useMemo(() => {
    if (!some) return nobody
    const has = new Set(list.map(ownerOf)),
      here = members.filter((m) => has.has(m.id)),
      // What somebody has noted stays when it leaves the team.
      gone = [...has].filter((id) => id !== everyone && !here.some((m) => m.id === id)).sort()
    return {
      names: new Map([
        [everyone, t('memory.everyone')],
        ...here.map((m) => [m.id, m.name] as const),
        ...gone.map((id) => [id, t('memory.formerMember')] as const),
      ]),
      colors: new Map(here.flatMap((m) => (m.look.main ? [[m.id, m.look.main] as const] : []))),
    }
  }, [some, list, members, t])
}
