import type { SkillUsage } from '@fledgent/contracts'
import { ArrowRight } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { installed } from '../../lib/agent'
import { names } from '../../lib/clients'
import { usageOf } from '../../lib/skills'
import { Meter } from '../../components/Meter'
import type { Grown } from './model'

/** Who used it, how often, and what stands in the way when nobody did. */
export function Use({ ctx, g }: { ctx: Ctx; g: Grown }) {
  const { t, fmt } = useI18n()
  const { a } = ctx
  const { rows } = usageOf(a, g.s)
  const most = Math.max(1, ...rows.map((r) => r.count))
  const ready = installed(a)
  function who({ client }: SkillUsage) {
    if (client === 'cli') return t('grown.terminal')
    return client === 'freehand' ? 'Freehand' : names[client]
  }
  return (
    <section className="grownPart">
      <h3>{t('grown.use')}</h3>
      {rows.length ? (
        <ul className="grownUses">
          {rows.map((r) => (
            <li key={r.client + r.action}>
              <span>
                {who(r)}
                <small>
                  {t(`grown.use_${r.client === 'cli' ? 'terminal' : r.action}`)} ·{' '}
                  {t('grown.lastUse', { time: fmt.time(r.last) })}
                </small>
              </span>
              <Meter value={r.count / most} />
              <b>{t('grown.times', { count: r.count })}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('grown.neverUsed')}</p>
      )}
      <p>
        {t(g.fromDocument ? 'grown.wayRead' : 'grown.wayDirect')}{' '}
        {ready.length
          ? t('grown.readyFor', { clients: ready.map((c) => names[c]).join(', ') })
          : t('grown.readyNone')}
      </p>
      {!ready.length && (
        <button className="link" onClick={() => ctx.run(ctx.a.id)}>
          {t('grown.openRun')} <ArrowRight size={15} />
        </button>
      )}
      <small>
        {g.kit &&
          t(g.fromDocument ? 'grown.costRead' : 'grown.costAlways', { count: g.kit.body }) + '. '}
        {t('grown.countHint')}
      </small>
    </section>
  )
}
