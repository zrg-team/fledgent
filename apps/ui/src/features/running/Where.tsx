import type { LiveTree } from '@fledgent/contracts'
import { Folder, FolderGit2, GitBranch } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { spotOf, type Session } from './model'

type Props = {
  s: Session
  root: string
  trees: LiveTree[]
  /** The tip needs the pointer, so a click here has to do what a click on the card does. */
  act: () => void
}

/** Where a session works: the project folder or a worktree, what is below it, and the branch. */
export function Where({ s, root, trees, act }: Props) {
  const { t } = useI18n()
  const spot = spotOf(s, root, trees)
  if (!spot) return null
  const kind = t(spot.tree ? 'running.worktree' : 'running.folder'),
    Icon = spot.tree ? FolderGit2 : Folder
  return (
    <small className="rnWhere">
      <span data-tree={spot.tree} data-tip={kind + ' · ' + spot.path} onClick={act}>
        <Icon aria-label={kind} />
        <span className="cut rnLocalName">{spot.name}</span>
        <span className="cut rnFullName">{spot.path}</span>
      </span>
      {s.branch && (
        <span className="rnLocalBranch" data-tip={t('running.branch') + ' · ' + s.branch} onClick={act}>
          <GitBranch aria-label={t('running.branch')} />
          <span className="cut">{s.branch}</span>
        </span>
      )}
    </small>
  )
}
