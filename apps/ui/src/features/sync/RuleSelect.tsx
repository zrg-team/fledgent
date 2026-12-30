import { SyncRule, type Client } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'

/** Which side counts where nothing shows the right one: one answer for all of them. */
export function RuleSelect({
  rule,
  own,
  disabled,
  choose,
}: {
  rule: SyncRule
  /** The clients that can be the one that counts. */
  own: readonly Client[]
  disabled?: boolean
  choose: (rule: SyncRule) => void
}) {
  const { t } = useI18n()
  return (
    <select
      aria-label={t('sync.restLabel')}
      value={rule}
      disabled={disabled}
      onChange={(e) => choose(SyncRule.parse(e.target.value))}
    >
      <option value="newer">{t('sync.rest_newer')}</option>
      {/* Of two clients, neither is the majority. */}
      {own.length > 2 && <option value="most">{t('sync.rest_most')}</option>}
      {own.map((c) => (
        <option key={c} value={c}>
          {t('sync.rest_one', { client: names[c] })}
        </option>
      ))}
    </select>
  )
}
