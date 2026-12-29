import type { Skill } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { ChevronRight } from 'lucide-react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { docFile, sessionClients, skillLabel, usageOf } from '../../lib/skills'
import { AutoTag } from '../grow/AutoTag'
import type { Grown } from '../grown/model'
import { percent } from './graph'

function skillEvidence(s: Skill, t: Translator) {
  const count = s.source_trajectories.length
  if (s.origin === 'resource')
    return t('map.sourceLines', {
      lines: count + (s.proof?.processed != null ? ' / ' + s.proof.processed : ''),
    })
  const score =
    s.baseline != null && s.candidate != null
      ? ' · ' + t('map.matchChange', { before: percent(s.baseline), after: percent(s.candidate) })
      : ''
  return t('map.evidence', { train: count, check: s.validation?.length ?? 0 }) + score
}

/** The skills that have grown from one kind of source. Closer up each one says more. */
export function SkillRows({
  ctx,
  list,
  expanded,
  port,
  lineage,
}: {
  ctx: Ctx
  list: Grown[]
  expanded: boolean
  port: Port
  lineage: (s: Skill) => void
}) {
  const { t } = useI18n()
  if (!list.length) return null
  return (
    <div className="nodeLines">
      {list.map((g) => {
        const { s, label, used, scores } = g,
          [score] = scores
        return (
          <button
            key={s.name}
            className={expanded ? 'nodeSkill' : 'nodeLine'}
            {...port('skill-' + s.name, 'agent')}
            onClick={() => lineage(s)}
            title={s.name}
          >
            <span className="nodeSkillTop">
              <b className="cut">{label}</b>
              <AutoTag of={s} />
              {!expanded && (
                <em>
                  {score
                    ? t('grown.change', { before: percent(score.before), after: percent(score.after) })
                    : used
                      ? t('grown.times', { count: used })
                      : ''}
                </em>
              )}
              <ChevronRight />
            </span>
            {expanded && <Full ctx={ctx} s={s} />}
          </button>
        )
      })}
    </div>
  )
}

/** Where the skill is from, who used it and when it was approved. */
function Full({ ctx, s }: { ctx: Ctx; s: Skill }) {
  const { t, fmt } = useI18n()
  const { rows, reads, loaded } = usageOf(ctx.a, s)
  const uses = rows.map(({ client, action, count, last }) => {
    const who = client === 'cli' ? 'CLI' : client === 'freehand' ? 'Freehand' : names[client]
    const how =
      action === 'loaded' ? 'map.usedLoaded' : client === 'cli' ? 'map.usedRead' : 'map.usedCalled'
    return `${who} · ${t(how)} ×${count} · ${fmt.time(last)}`
  })
  const { appliedRev, appliedAt } = s.proof ?? {}
  const missing = s.origin === 'resource' ? !docFile(s) : !sessionClients(s).length
  return (
    <>
      <span>
        {s.origin === 'sleep' ? 'SkillOpt-Sleep' : 'Resource2Skill'} · {skillEvidence(s, t)}
      </span>
      {missing && <small>{t('map.provenanceMissing')}</small>}
      <span className="nodeUse" data-s={reads ? 'read' : loaded ? 'loaded' : undefined}>
        <i />
        {uses.join(' • ') || t('map.notUsedYet')}
      </span>
      <span className="nodeProof">
        {s.name} ·{' '}
        {appliedRev != null
          ? t(s.auto ? 'grow.addedIn' : 'map.approvedIn', { rev: appliedRev })
          : t('map.versionMissing')}
        {appliedAt ? ' · ' + fmt.time(appliedAt) : ''}
        <small>
          {s.source_trajectories.join(' · ')}
          {s.validation?.length
            ? ' / ' + t('map.checkedWith', { sessions: s.validation.join(' · ') })
            : ''}
        </small>
      </span>
    </>
  )
}

/** The skill that is being made. */
export function DraftRow({ ctx, port }: { ctx: Ctx; port: Port }) {
  const { t } = useI18n()
  const { trial } = ctx.a
  if (!trial) return null
  const state =
    trial.state === 'rejected'
      ? t('map.draftFailed')
      : trial.state === 'review'
        ? t('common.pendingReview')
        : t(trial.auto ? 'grow.testing' : 'map.draftWaiting')
  const about = trial.skill
    ? skillLabel(trial.skill, t)
    : t('common.trainSessions', { count: trial.train.length }) +
      ' · ' +
      t('map.checks', { count: trial.validation.length })
  return (
    <button className="nodeSkill isDraft" {...port('draft', 'agent~')} onClick={() => ctx.go('studio')}>
      <b>{t('map.draftOf', { engine: trial.mode === 'sleep' ? 'SkillOpt-Sleep' : 'Resource2Skill' })}</b>
      <small>
        {about} · {state}
      </small>
    </button>
  )
}
