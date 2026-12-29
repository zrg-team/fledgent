import type { Trial } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Notice } from '../../components/Notice'
import { Fact, PageBar } from '../../components/PageBar'
import { useI18n } from '../../i18n/I18nProvider'
import { needsUser } from '../../lib/evaluation'
import { DraftReview } from './DraftReview'
import { LiveRun } from './LiveRun'
import { PendingRun } from './PendingRun'

/** A new skill on its way to the agent. What the page shows depends on how far it is. */
export function Draft({ ctx, trial }: { ctx: Ctx; trial: Trial }) {
  const { t } = useI18n()
  const { a } = ctx
  const outdated = trial.rev !== a.rev,
    wait = trial.state === 'waiting',
    rejected = trial.state === 'rejected',
    run = wait && a.terminal && !a.terminal.ended ? a.terminal : undefined
  const state = run
    ? 'studio.running'
    : outdated
      ? 'studio.outdated'
      : wait
        ? needsUser(a)
          ? 'studio.awaiting'
          : 'grown.draftAuto'
        : rejected
          ? 'studio.notImproved'
          : 'common.pendingReview'
  const asks = state === 'studio.awaiting' || state === 'common.pendingReview'
  return (
    <>
      <PageBar
        lead={
          <Chip tone={run ? 'good' : asks ? 'ask' : outdated || rejected ? 'warn' : undefined}>
            {t(state)}
          </Chip>
        }
        facts={
          <Fact>
            {trial.mode === 'resource'
              ? 'Resource2Skill + SkillLens'
              : t('studio.round', { round: trial.round })}
          </Fact>
        }
      />
      {outdated && <Notice kind="warn">{t('studio.profileChanged')}</Notice>}
      {run ? (
        <LiveRun ctx={ctx} trial={trial} run={run} />
      ) : wait ? (
        <PendingRun ctx={ctx} trial={trial} outdated={outdated} />
      ) : (
        <DraftReview ctx={ctx} trial={trial} outdated={outdated} />
      )}
    </>
  )
}
