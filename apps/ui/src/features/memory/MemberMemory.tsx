import type { View } from '@fledgent/contracts'
import { UserRound } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'
import { everyone } from './model'

/** Who a memory belongs to. Everyone together has the figure of the project. */
export function OwnerMark({ id, project, size }: { id: string; project?: View; size: number }) {
  const { members } = useTeam(id === everyone ? undefined : project?.id)
  if (id === everyone) return project && <AgentAvatar id={project.id} />
  const member = members.find((m) => m.id === id)
  return member && project ? <MemberIcon member={member} project={project} size={size} /> : <UserRound />
}

/** The same as large as the other signs in a list, whoever it is. A figure has room for a hat around it. */
export function OwnerFace({ id, project }: { id: string; project?: View }) {
  return (
    <i className="memFace">
      <OwnerMark id={id} project={project} size={38} />
    </i>
  )
}

/** Only visible member notes need their team's roster. */
export function MemberMemory({
  id,
  project,
  compact,
}: {
  id: string
  project?: View
  compact?: boolean
}) {
  const { t } = useI18n()
  const { members, loaded } = useTeam(project?.id)
  const name = members.find((m) => m.id === id)?.name ?? (loaded ? t('memory.formerMember') : '…')
  const label = t('memory.memberNote', { name })
  const mark = <OwnerMark id={id} project={project} size={22} />
  return compact ? (
    <span className="tile memDyed" role="img" aria-label={label} data-tip={label}>
      {mark}
    </span>
  ) : (
    <span className="memOwner">
      {mark}
      <span>{label}</span>
    </span>
  )
}
