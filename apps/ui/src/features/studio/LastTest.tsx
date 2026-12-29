import { ArrowRight, Check, Minus } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Compare } from '../../components/Compare'
import { DetailsTitle } from '../../components/details/DetailsTitle'
import { useI18n } from '../../i18n/I18nProvider'
import { LastRun } from './LastRun'

/** What the last test of a draft from sessions led to. The draft itself is gone by then. */
export function LastTest({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const run = ctx.a.evaluation?.sessions
  const item = run?.ended ? run.items[0] : undefined
  if (!item || (item.state !== 'added' && item.state !== 'same')) return null
  const { before, after } = item
  if (before === undefined || after === undefined) return null
  const added = item.state === 'added'
  const skill = added && ctx.a.policy.skills?.find((s) => s.origin === 'sleep')
  return (
    <section className="card pad studioLast">
      <div>
        <DetailsTitle
          kind={fmt.time(run!.ended!)}
          mark={
            <span className="tile" data-tone={added ? 'good' : undefined}>
              {added ? <Check /> : <Minus />}
            </span>
          }
        >
          {t(added ? 'studio.addedTitle' : 'studio.sameTitle')}
        </DetailsTitle>
        <p>{t(added ? 'studio.addedBody' : 'studio.sameBody')}</p>
        {skill && (
          <button className="link" onClick={() => ctx.openGrown(skill)}>
            {t('studio.viewSkill')} <ArrowRight />
          </button>
        )}
      </div>
      <div className="grownScore">
        <Compare before={before} after={after} />
      </div>
      <LastRun ctx={ctx} />
    </section>
  )
}
