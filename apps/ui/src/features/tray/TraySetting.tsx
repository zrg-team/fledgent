import { Setting } from '../../components/Setting'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { trays } from '../../services/api'
import { choose, useTrayChoices } from './store'

const texts = {
  tray: ['tray.title', 'tray.hint'],
  notify: ['tray.notify', 'tray.notifyHint'],
  login: ['tray.login', 'tray.loginHint'],
  iconOnly: ['tray.iconOnly', 'tray.iconOnlyHint'],
} as const

/** What stays when the window is closed. The browser has no icon, and without one there is no more. */
export function TraySetting() {
  const { t } = useI18n()
  const now = useTrayChoices()
  if (!trays.able) return null
  const all = ['tray', 'notify', 'login', 'iconOnly'] as const
  return (now.tray ? all : all.slice(0, 1)).map((what) => {
    if (what === 'iconOnly' && !now.login) return null
    const [title, hint] = texts[what]
    return (
      <Setting key={what} title={t(title)} body={t(hint)}>
        <Toggle on={now[what]} label={t(title)} flip={() => choose(what, !now[what])} />
      </Setting>
    )
  })
}
