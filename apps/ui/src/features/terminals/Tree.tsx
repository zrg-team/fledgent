import { GitBranch } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

/** The worktree that an agent works in. Without one it works in the folder of the project. */
export function Tree({ name }: { name?: string }) {
  const { t } = useI18n()
  if (!name) return null
  return (
    <span className="tmTree" title={t('running.worktree') + ' · ' + name}>
      <GitBranch aria-label={t('running.worktree')} />
      <span className="cut">{name}</span>
    </span>
  )
}
