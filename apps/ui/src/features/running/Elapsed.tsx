import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'

/** A clock that counts up from `since`, or down to `until`. */
export function Elapsed({ since, until }: { since: number; until?: number | null }) {
  const { t } = useI18n()
  return <time>{useMoment((now) => elapsed(t, until ? until - now : now - since))}</time>
}
