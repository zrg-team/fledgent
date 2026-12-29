import type { Ctx } from '../../app/context'
import { More } from '../../components/More'
import { Terminal } from '../../components/Terminal'
import { useI18n } from '../../i18n/I18nProvider'

/** What the last run showed. */
export function LastRun({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const run = ctx.a.terminal
  if (!run?.ended) return null
  return (
    <More title={t('studio.lastRun')}>
      <Terminal key={run.id} id={run.id} label={t('studio.lastRun')} />
    </More>
  )
}
