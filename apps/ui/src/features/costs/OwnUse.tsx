import { totals, type UsageRow } from '@fledgent/contracts'
import { Bit } from '../../components/Bit'
import { useI18n } from '../../i18n/I18nProvider'
import { money, type Totals } from './model'

/** What Fledgent's own features used, as a part of the total. */
export function OwnUse({ rows, spend }: { rows: UsageRow[]; spend: Totals }) {
  const { t, fmt } = useI18n()
  const of = (...parts: UsageRow['part'][]) => totals(rows.filter((r) => parts.includes(r.part)))
  const cost = (sum: Totals) => <b>{sum.calls ? money(fmt, sum) : fmt.usd(0)}</b>
  const detail = (sum: Totals, none: string) =>
    sum.calls
      ? t('costs.ownDetail', { tokens: fmt.compact(sum.tokens), calls: fmt.number(sum.calls) })
      : none
  const all = of('skills', 'started'),
    skills = of('skills'),
    started = of('started')
  return (
    <div className="ownUse">
      <Bit />
      <span data-tip={t('costs.ownShare', { percent: fmt.percent(all.tokens / (spend.tokens || 1)) })}>
        {t('costs.own')} {cost(all)}
      </span>
      <small data-tip={detail(skills, t('costs.ownNoSkills'))}>
        {t('costs.part_skills')} {cost(skills)}
      </small>
      <small data-tip={detail(started, t('costs.ownNoSessions'))}>
        {t('costs.part_started')} {cost(started)}
      </small>
      <small data-tip={t('costs.ownLocalNote')}>
        {t('costs.ownLocal')} <b>{fmt.usd(0)}</b>
      </small>
    </div>
  )
}
