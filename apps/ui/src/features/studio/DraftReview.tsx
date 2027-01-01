import type { Trial } from '@fledgent/contracts'
import { Check } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Compare } from '../../components/Compare'
import { Gain } from '../../components/Gain'
import { Lesson } from '../../components/Lesson'
import { More } from '../../components/More'
import { Notice } from '../../components/Notice'
import { SourceIds } from '../../components/SourceIds'
import { useI18n } from '../../i18n/I18nProvider'
import { installed } from '../../lib/agent'
import { names } from '../../lib/clients'
import { demo } from '../../services/api'
import { oldRoom } from '../../lib/skillRoom'
import { ReviewBar, ReviewCard } from '../grow/ReviewCard'
import { SkillWarning } from '../grow/SkillWarning'
import { LastRun } from './LastRun'
import { SessionSet } from './SessionSet'

/** What a draft says and what its test showed. The user decides whether the agent gets it. */
export function DraftReview({ ctx, trial, outdated }: { ctx: Ctx; trial: Trial; outdated: boolean }) {
  const { t } = useI18n()
  const { a, go, send } = ctx
  const { skill, baseline: before, candidate: after } = trial
  const rejected = trial.state === 'rejected',
    fromFile = trial.mode === 'resource',
    scored = before != null && after != null,
    left = skill?.proof?.omitted ?? []
  const ready = installed(a)
    .map((c) => names[c])
    .join(', ')
  /** A new text for a skill that the project has takes no place. */
  const known = (a.policy.skills ?? []).some((s) =>
      fromFile ? s.name === skill?.name : s.origin === 'sleep',
    ),
    adds = known || rejected ? 0 : 1
  async function apply() {
    if (!(await send({ op: 'resolve', accept: true }))) return
    if (skill) ctx.openSkill(skill)
    else go('home')
  }
  return (
    <ReviewCard
      title={rejected ? t('studio.keepProfile') : skill?.description || t('studio.draft')}
      about={
        rejected
          ? t('studio.rejected') + (trial.gate ? ' ' + trial.gate : '')
          : ready
            ? t('studio.willUpdate', { clients: ready })
            : t('studio.installAfter')
      }
      path={{ drafted: 1, tested: scored ? 1 : 0, added: 0 }}
    >
      <div className="draftBody">
        {scored && (
          <div className="grownScore">
            <div className="between">
              <b>{t('studio.matchRate', { count: trial.validation.length })}</b>
              <b className={after > before ? 'grownGain' : undefined}>
                <Gain from={before} to={after} />
              </b>
            </div>
            <Compare before={before} after={after} />
            <small>
              {demo && t('studio.sampleScore') + ' · '}
              {t('studio.scoreHint')}
            </small>
          </div>
        )}
        {skill && <Lesson s={skill} />}
        {fromFile ? (
          <>
            {!!left.length && (
              <More title={t('studio.outsideLines')}>
                <SourceIds ids={left} />
              </More>
            )}
            <Notice>{t('studio.recheck')}</Notice>
          </>
        ) : (
          <SessionSet trial={trial} />
        )}
        <LastRun ctx={ctx} />
      </div>
      <ReviewBar>
        <SkillWarning ctx={ctx} adds={adds} />
        {fromFile && (
          <small className="grow">
            {skill?.file} ·{' '}
            {t('studio.linesOf', {
              used: skill?.source_trajectories.length ?? 0,
              total: skill?.proof?.processed ?? '—',
            })}
          </small>
        )}
        <div className="reviewActs">
          <button className="btn" onClick={() => send({ op: 'resolve', accept: false })}>
            {t('studio.discard')}
          </button>
          {!rejected && (
            <button disabled={outdated || adds > oldRoom(a)} className="btn primary" onClick={apply}>
              <Check />
              {t('studio.apply')}
            </button>
          )}
        </div>
      </ReviewBar>
    </ReviewCard>
  )
}
