import type { Ctx } from '../../app/context'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { useSharing } from './useSharing'

/** One memory for all clients of a project, or each its own. */
export function Sharing({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { on, set, busy } = useSharing(ctx)
  return (
    <div className="keepLine memShare">
      <span>
        <b>{t('memory.share')}</b>
        <small>{t(on ? 'memory.shareOn' : 'memory.shareOff')}</small>
      </span>
      <Toggle on={on} label={t('memory.share')} disabled={busy} flip={() => void set(!on)} />
    </div>
  )
}
