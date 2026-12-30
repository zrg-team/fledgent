import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { trays } from '../../services/api'
import { setTray, useTrayOn } from './store'

/** Whether an icon stays when the window is closed. The browser has none. */
export function TraySetting() {
  const { t } = useI18n()
  const on = useTrayOn()
  if (!trays.able) return null
  return (
    <Setting title={t('tray.title')} body={t('tray.hint')}>
      <Toggle on={on} label={t('tray.title')} flip={() => setTray(!on)} />
    </Setting>
  )
}
