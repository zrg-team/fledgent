import { Columns2, FolderOpen, LoaderCircle, Monitor, Plus } from 'lucide-react'
import { AgentAvatar } from '../agents/AgentAvatars'
import { useI18n } from '../../i18n/I18nProvider'
import { FoldTitle } from './Fold'
import type { Counts, PartKind } from './list'
import type { Acts } from './useActs'

const titles = {
  here: 'terminals.inApp',
  outside: 'terminals.outside',
  earlier: 'terminals.earlier',
  said: 'terminals.inChats',
} as const

/** The name of a project, or of another part of the list. A click opens or closes it. */
export function PartRow({
  id,
  part,
  agent,
  name,
  open,
  holds,
  fixed,
  busy,
  side,
  bring,
  acts,
  ...counts
}: Counts & {
  id: string
  part: PartKind
  agent?: string
  /** The project name, as long as it is still there. */
  name?: string
  open: boolean
  holds: boolean
  /** A search has opened it. */
  fixed: boolean
  busy: boolean
  /** Shows its sessions side by side. */
  side?: () => void
  /** Brings all of them into the app. */
  bring?: () => void
  acts: Acts
}) {
  const { t } = useI18n()
  const project = part === 'project',
    // Fledgent also does work itself that belongs to no project.
    whole = project && !agent
  const title = whole
    ? t('notices.computer')
    : project
      ? (name ?? t('terminals.otherProject'))
      : t(titles[part])
  return (
    <header>
      <FoldTitle {...{ id, open, holds, fixed, counts }}>
        {whole ? (
          <i className="avatar">
            <Monitor />
          </i>
        ) : (
          project && <AgentAvatar id={agent!} />
        )}
        <span className="cut">{title}</span>
      </FoldTitle>
      {busy && (
        <LoaderCircle className="turning" size={14} role="img" aria-label={t('common.reading')} />
      )}
      {project && agent && name !== undefined && (
        <button
          className="iconBtn small"
          aria-label={t('terminals.openProject') + ': ' + title}
          data-tip={t('terminals.openProject')}
          onClick={() => acts.openProject(agent)}
        >
          <FolderOpen />
        </button>
      )}
      {side && (
        <button
          className="iconBtn small"
          aria-label={t('terminals.viewAll')}
          data-tip={t('terminals.viewAll')}
          onClick={side}
        >
          <Columns2 />
        </button>
      )}
      {agent && name !== undefined && (
        <button
          className="iconBtn small"
          aria-label={t('terminals.startIn', { name: name ?? '' })}
          data-tip={t('terminals.startIn', { name: name ?? '' })}
          onClick={() => acts.run(agent)}
        >
          <Plus />
        </button>
      )}
      {bring && (
        <button className="link" onClick={bring}>
          {t('terminals.bringAll')}
        </button>
      )}
    </header>
  )
}
