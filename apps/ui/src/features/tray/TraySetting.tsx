import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { mac } from '../../lib/keys'
import { trays } from '../../services/api'
import { choose, useTrayChoices } from './store'

const texts = {
  tray: [mac ? 'tray.titleMac' : 'tray.title', 'tray.hint'],
  notify: ['tray.notify', 'tray.notifyHint'],
  login: [mac ? 'tray.loginMac' : 'tray.login', 'tray.loginHint'],
  iconOnly: ['tray.iconOnly', 'tray.iconOnlyHint'],
} as const

/** Automatic startup is independent of the icon. Both belong to the desktop app. */
export function TraySetting() {
  const { t } = useI18n()
  const now = useTrayChoices()
  if (!trays.able) return null
  const all = ['tray', 'notify', 'login', 'iconOnly'] as const
  return all.map((what) => {
    if (what === 'notify' && !now.tray) return null
    if (what === 'iconOnly' && !(now.tray && now.login)) return null
    const [title, hint] = texts[what]
    return (
      <Setting key={what} title={t(title)} body={t(hint)}>
        <Toggle on={now[what]} label={t(title)} flip={() => choose(what, !now[what])} />
      </Setting>
    )
  })
}
