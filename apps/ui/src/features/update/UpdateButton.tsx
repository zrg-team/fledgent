import { useI18n } from '../../i18n/I18nProvider'
import { waits, type AppNews } from './model'
import { updating } from './store'

/** The next step to a new version: get it, or open the app with it. */
export function UpdateButton({ news }: { news: AppNews }) {
  const { t } = useI18n()
  if (!waits(news)) return null
  const ready = news.stage === 'ready',
    again = news.failed && news.failed.at !== 'looking'
  return (
    <button className="btn primary" onClick={() => void (ready ? updating.place() : updating.load())}>
      {t(again ? 'update.again' : ready ? 'update.reload' : 'update.get')}
    </button>
  )
}
