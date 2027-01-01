import { maxOwnSkills } from '@fledgent/contracts'
import { useState, type ComponentType, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { oldRoom } from '../../lib/skillRoom'

type Box = ComponentType<{ children: ReactNode; kind?: string }>

/**
 * The choice before a project gets its 13th skill. It stands where skills are about to be added, and
 * only while they do not fit. A project that simply has 12 skills is told nothing.
 */
export function SkillWarning({
  ctx,
  adds,
  as: Around = Notice,
}: {
  ctx: Ctx
  /** How many new skills would be added. */
  adds: number
  as?: Box
}) {
  const { t } = useI18n()
  const { a, send, working } = ctx
  if (adds <= 0 || adds <= oldRoom(a)) return null
  return (
    <Around kind="warn">
      <span className="skillWarning" role="status">
        <span>{t('errors.skillCompatibility')}</span>
        <button
          className="btn small"
          disabled={working}
          onClick={() => void send({ op: 'allowMoreSkills' })}
        >
          {t('grow.allowMoreSkills')}
        </button>
      </span>
    </Around>
  )
}

/** Says beside the switch for learning that new skills wait, and has the choice behind one click. */
export function SkillPause({ ctx, as }: { ctx: Ctx; as: Box }) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  const skills = ctx.a.policy.skills ?? []
  // With all places for its own skills taken, more room would change nothing for it.
  if (oldRoom(ctx.a) > 0 || skills.filter((s) => s.auto).length >= maxOwnSkills) return null
  if (open) return <SkillWarning ctx={ctx} adds={1} as={as} />
  return (
    <small>
      {t('grow.paused')}{' '}
      <button className="autoRestart" onClick={() => show(true)}>
        {t('grow.pausedChoice')}
      </button>
    </small>
  )
}
