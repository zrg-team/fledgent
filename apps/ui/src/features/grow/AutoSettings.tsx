import type { Ctx } from '../../app/context'
import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { useAutoTidy } from '../memory/tidy/useAutoTidy'
import { growHint } from './hint'
import { type From, useGrow } from './useGrow'

/** The same choices as below "Auto learn" at the top, with more about each. */
export function AutoSettings({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  return (
    <>
      <section className="card pad">
        <h2>{t('grow.title')}</h2>
        <p>{t('grow.subtitle')}</p>
        <Choice ctx={ctx} from="sessions" />
        <Choice ctx={ctx} from="documents" />
      </section>
      <section className="card pad">
        <h2>{t('tidy.auto')}</h2>
        <Memories ctx={ctx} />
      </section>
    </>
  )
}
function Choice({ ctx, from }: { ctx: Ctx; from: From }) {
  const { t } = useI18n()
  const { on, busy, set } = useGrow(ctx, from)
  return (
    <Setting title={t(`grow.${from}`)} body={growHint(from, t)}>
      <Toggle label={t(`grow.${from}`)} on={on} disabled={busy} flip={() => void set(!on)} />
    </Setting>
  )
}
function Memories({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { on, busy, set } = useAutoTidy(ctx)
  return (
    <Setting title={t('tidy.autoWhat')} body={t('tidy.autoAboutOne')}>
      <Toggle label={t('tidy.autoWhat')} on={on} disabled={busy} flip={() => void set(!on)} />
    </Setting>
  )
}
