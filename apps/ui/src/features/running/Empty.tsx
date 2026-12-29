import { Play } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { Orb } from './Orb'

/** Nobody works here. Says what would appear, and offers the way to start. */
export function Empty({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  return (
    <div className="blank rnBlank">
      <Orb client={ctx.client} state="idle" />
      <h2>{t('running.emptyTitle')}</h2>
      <p>{t('running.emptyBody')}</p>
      <button className="btn primary" onClick={() => ctx.run(ctx.a.id)}>
        <Play /> {t('common.runAgent')}
      </button>
    </div>
  )
}
