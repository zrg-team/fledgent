import type { MemoryMode } from '@fledgent/contracts'
import { ArrowRight, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Bit } from '../../components/Bit'
import { useI18n } from '../../i18n/I18nProvider'
import { knowsProject } from '../team/MemoryMode'
import { openMember } from '../team/open'
import { OwnerMark } from './MemberMemory'
import { useSharing } from './useSharing'

type Props = {
  ctx: Ctx
  id: string
  name: string
  /** What it may remember. Missing for somebody who has left the team. */
  mode?: MemoryMode
}

/** The member whose memory is shown, how it remembers, and the way to its panel, where that is chosen. */
export function ChosenMember({ ctx, id, name, mode, leave }: Props & { leave: () => void }) {
  const { t } = useI18n()
  return (
    <div className="memPlace">
      <OwnerMark id={id} project={ctx.a} size={32} />
      <b className="cut">{name}</b>
      <small className="cut">{mode && t(`team.memory_${mode}`)}</small>
      {mode && (
        <button className="link" onClick={() => openMember(ctx, id)}>
          {t('memory.openMember')}
          <ArrowRight />
        </button>
      )}
      <button
        className="iconBtn small"
        data-tip={t('memory.leaveMember')}
        aria-label={t('memory.leaveMember')}
        onClick={leave}
      >
        <X />
      </button>
    </div>
  )
}

/** Below its own notes: what it knows from the project. Without own ones, also why there are none. */
export function MemberKnows({
  ctx,
  name,
  mode,
  none,
  shared,
  show,
}: Omit<Props, 'id'> & {
  /** It has written nothing down yet. */
  none: boolean
  /** How many notes the project has. */
  shared: number
  /** Shows those. */
  show: () => void
}) {
  const { t } = useI18n()
  const sharing = useSharing(ctx)
  const reads = !!mode && knowsProject(mode) && sharing.on && shared > 0
  const more = (look: string): ReactNode =>
    reads && (
      <button className={look} onClick={show}>
        {t('memory.memberReads', { count: shared })}
        <ArrowRight />
      </button>
    )
  if (!none) return more('link memMore')
  return (
    <div className="blank">
      <Bit scene="sleep" />
      <b>{t(mode === 'off' ? 'memory.memberOff' : 'memory.memberEmpty', { name })}</b>
      <p>{mode === 'off' ? t('memory.memberOffBody') : t('team.growsAlone', { name })}</p>
      {more('btn')}
    </div>
  )
}
