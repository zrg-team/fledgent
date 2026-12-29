import type { Skill } from '@fledgent/contracts'
import { ArrowLeft, Sprout } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useBoard } from '../../components/canvas/useBoard'
import { PageBar } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { inField } from '../../lib/fields'
import { skillLabel, usageLabel, usageOf } from '../../lib/skills'
import { buildDetail } from './buildDetail'
import { BuildView } from './BuildView'
import { keyOf, skillSize } from './graph'

/** How one skill was made, step by step, with the way back to the whole project. */
export function SkillMap({
  ctx,
  s,
  open,
  back,
}: {
  ctx: Ctx
  s: Skill
  open: (s: Skill) => void
  back: () => void
}) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const all = a.policy.skills ?? []
  /** The step whose text is below the map. */
  const [step, pick] = useState('skill')
  const board = useBoard(a.id + '/skill/' + s.name, skillSize)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inField(e) && !document.querySelector('dialog[open]')) back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [back])
  const detail = buildDetail(s, step, t)
  return (
    <>
      <PageBar
        lead={
          <>
            <button className="btn ghost small" onClick={back}>
              <ArrowLeft />
              {t('app.page_home')}
            </button>
            <select
              aria-label={t('map.learnedSkills')}
              value={keyOf(s)}
              onChange={(e) => open(all.find((x) => keyOf(x) === e.target.value)!)}
            >
              {all.map((x) => (
                <option key={keyOf(x)} value={keyOf(x)}>
                  {skillLabel(x, t)}
                </option>
              ))}
            </select>
          </>
        }
        facts={<span>{usageLabel(usageOf(a, s), t)}</span>}
      />
      <BuildView ctx={ctx} s={s} board={board} pick={pick} chosen={step} />
      {detail && (
        <div className="proofTray">
          <div className="proofStamp">
            <span>{s.origin === 'sleep' ? 'SkillOpt-Sleep' : 'Resource2Skill'}</span>
            <b>
              {s.proof?.appliedRev != null
                ? 'v' + s.proof.inputRev + ' → v' + s.proof.appliedRev
                : t('map.oldRecord')}
            </b>
            <small>
              {s.proof?.appliedAt ? fmt.time(s.proof.appliedAt) : t('map.approvalTimeMissing')}
            </small>
          </div>
          <div key={step} className="proofText">
            <b>{detail[0]}</b>
            <pre>{detail[1]}</pre>
          </div>
          <button className="btn primary" onClick={() => ctx.openGrown(s)}>
            <Sprout />
            {t('app.page_grown')}
          </button>
        </div>
      )}
    </>
  )
}
