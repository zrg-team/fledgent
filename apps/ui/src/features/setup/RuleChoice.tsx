import { SyncRule } from '@fledgent/contracts'
import { Scale } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { canGuess, type Plan } from './model'

/**
 * What counts where nothing shows the right side. One choice settles all of these at once, so nobody has
 * to go through them one after the other.
 */
export function RuleChoice({
  plan,
  change,
  short,
}: {
  plan: Plan
  change: (part: Partial<Plan>) => void
  /** The number stands beside it already. */
  short?: boolean
}) {
  const { t } = useI18n()
  const { list, clients } = plan.from,
    count = list.filter(canGuess).length
  if (!count) return null
  // Of two clients, neither is the majority.
  const rules: SyncRule[] = ['newer', ...(clients.length > 2 ? (['most'] as const) : []), ...clients]
  return (
    <label className="obRule">
      <Scale />
      <span>{short ? t('setup.noProofUse') : t('setup.unproven', { count })}</span>
      <select value={plan.rule} onChange={(e) => change({ rule: SyncRule.parse(e.target.value) })}>
        {rules.map((r) => (
          <option key={r} value={r}>
            {r === 'newer' || r === 'most'
              ? t(`setup.rule_${r}`)
              : t('setup.rule_client', { client: names[r] })}
          </option>
        ))}
      </select>
    </label>
  )
}
