import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import { serverTitle } from '../../lib/servers'
import type { DialogProps } from './catalog'

export function RemoveServer({ ctx, chosen, close }: DialogProps) {
  const { t } = useI18n()
  return (
    <Confirm
      forGood
      title={t('mcp.removeTitle', { name: serverTitle(chosen, t) })}
      action={t('common.remove')}
      problem={ctx.error}
      run={() => ctx.send({ op: 'deleteMcp', localId: chosen.localId! })}
      close={close}
    >
      <p>
        {t('mcp.removeBody')} {chosen.locked && t('mcp.removeKeyToo')}
      </p>
      <p>{t('mcp.removeKeeps')}</p>
    </Confirm>
  )
}
