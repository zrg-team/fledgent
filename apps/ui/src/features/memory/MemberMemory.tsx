import type { View } from '@fledgent/contracts'
import { LockKeyhole } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { MemberIcon } from '../team/MemberIcon'
import { useTeam } from '../team/store'

/** Only visible member notes need their team's roster. A removed member keeps its ID. */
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
  const { members } = useTeam(project?.id)
  const member = members.find((m) => m.id === id)
  const label = t('memory.memberNote', { name: member?.name ?? id })
  const mark =
    member && project ? <MemberIcon member={member} project={project} size={22} /> : <LockKeyhole />
  return compact ? (
    <span className="tile memDyed" role="img" aria-label={label} data-tip={label}>
      {mark}
    </span>
  ) : (
    <span className="row">
      {mark}
      <span>{label}</span>
    </span>
  )
}
