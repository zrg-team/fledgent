import type { MemoryMode } from '@fledgent/contracts'
import { ArrowRight, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Bit } from '../../components/Bit'
import { useI18n } from '../../i18n/I18nProvider'
import { keepsOwn, knowsProject } from '../team/MemoryMode'
import { openMember } from '../team/open'
import { OwnerFace } from './MemberMemory'
import { everyone } from './model'
import type { Owners } from './useOwners'
import { useSharing } from './useSharing'

/** So many figures stand in a line before it says enough. */
const few = 5

/** Whose memory is shown. A single member also says how it remembers, and leads to its panel. */
export function ChosenMembers({
  ctx,
  ids,
  owners: { names, modes },
  leave,
}: {
  ctx: Ctx
  ids: readonly string[]
  owners: Owners
  /** Shows those of everyone again. */
  leave: () => void
}) {
  const { t, fmt } = useI18n()
  const one = ids.length === 1 ? ids[0]! : undefined,
    mode = one && modes.get(one)
  return (
    <div className="memPlace" data-many={!one || undefined}>
      {ids.slice(0, few).map((id) => (
        <OwnerFace key={id} id={id} project={ctx.a} />
      ))}
      <b className="cut">{fmt.list(ids.map((id) => names.get(id)!))}</b>
      <small className="cut">
        {one === everyone ? t('memory.ofProject') : mode && t(`team.memory_${mode}`)}
      </small>
      {one && mode && (
        <button className="link" onClick={() => openMember(ctx, one)}>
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

/** Below the notes of one member: what it knows from the project. Without own ones, also why. */
export function MemberKnows({
  ctx,
  name,
  mode,
  none,
  shared,
  show,
}: {
  ctx: Ctx
  name: string
  /** What it may remember. Missing for somebody who has left the team. */
  mode?: MemoryMode
  /** It has written nothing down yet. */
  none: boolean
  /** How many notes the project has. */
  shared: number
  /** Shows those, too. */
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
  if (!none)
    return (
      <>
        {mode && !keepsOwn(mode) && <small className="memMore">{t('memory.memberKeeps')}</small>}
        {more('link memMore')}
      </>
    )
  return (
    <div className="blank">
      <Bit scene="sleep" />
      <b>{t(mode === 'off' ? 'memory.memberOff' : 'memory.memberEmpty', { name })}</b>
      <p>{mode === 'off' ? t('memory.memberOffBody') : t('team.growsAlone', { name })}</p>
      {more('btn')}
    </div>
  )
}
