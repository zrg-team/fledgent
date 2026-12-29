import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { used } from '../../lib/agent'
import { AgentAvatar } from '../agents/AgentAvatars'

/** The project, in the middle: everything about it comes together here, and every client gets it. */
export function Hub({
  ctx,
  expanded,
  port,
  out,
}: {
  ctx: Ctx
  expanded: boolean
  port: Port
  /** What it gives. */
  out: string
}) {
  const { t } = useI18n()
  const { a, go } = ctx
  return (
    <button {...port('agent', out)} data-move="agent" className="node hub" onClick={() => go('library')}>
      <AgentAvatar id={a.id} />
      <b>{a.name}</b>
      <small>{t('map.items', { rev: a.rev, count: used(a) })}</small>
      {expanded && <small>{a.root}</small>}
    </button>
  )
}
