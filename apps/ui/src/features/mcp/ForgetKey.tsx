import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import { serverTitle } from '../../lib/servers'
import type { DialogProps } from './catalog'

export function ForgetKey({ ctx, chosen, close }: DialogProps) {
  const { t } = useI18n()
  return (
    <Confirm
      forGood
      title={t('mcp.deleteSavedKey')}
      action={t('mcp.deleteKey')}
      problem={ctx.error}
      run={() => ctx.send({ op: 'forgetMcpKey', localId: chosen.localId! })}
      close={close}
    >
      <p>{t('mcp.deleteKeyBody', { name: serverTitle(chosen, t) })}</p>
      <p>{t(chosen.transport === 'http' ? 'mcp.deleteKeyHttp' : 'mcp.deleteKeyStdio')}</p>
    </Confirm>
  )
}
