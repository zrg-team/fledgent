import { readingTimes } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'

/** How often the agent reads its documents by itself. */
export function Schedule({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send } = ctx
  return (
    <select
      aria-label={t('documents.schedule')}
      value={a.documents?.every ?? 0}
      onChange={(e) => send({ op: 'documents', every: Number(e.target.value) })}
    >
      {readingTimes.map((every) => (
        <option key={every} value={every}>
          {t(`documents.every_${every}`)}
        </option>
      ))}
    </select>
  )
}
