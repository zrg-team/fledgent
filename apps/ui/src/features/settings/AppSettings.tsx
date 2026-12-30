import type { Ctx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { Setting } from '../../components/Setting'
import { useI18n } from '../../i18n/I18nProvider'
import { LanguageSelect } from '../../i18n/LanguageSelect'
import { ThemePicker } from '../../theme/ThemePicker'
import { TraySetting } from '../tray/TraySetting'
import { UpdateSettings } from '../update/UpdateSettings'
import { VaultButton } from '../vault/VaultButton'

/** Settings of the whole app. Those of one agent are in its own tab. */
export function AppSettings({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  return (
    <div className="page">
      <Heading title={t('app.page_appSettings')} sub={t('settings.appSubtitle')} />
      <section className="card pad">
        <Setting title={t('common.language')} body={t('settings.languageHint')}>
          <LanguageSelect />
        </Setting>
        <TraySetting />
        {ctx.db.agents.length > 0 && (
          <Setting title={t('vault.title')} body={t('settings.vaultHint')}>
            <VaultButton ctx={ctx} />
          </Setting>
        )}
      </section>
      <UpdateSettings />
      <ThemePicker />
    </div>
  )
}
