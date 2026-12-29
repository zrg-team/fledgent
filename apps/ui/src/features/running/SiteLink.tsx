import { ExternalLink } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useActs } from './acts'

/** The address of something that answers on this computer. A click opens it in the browser. */
export function SiteLink({ port, words }: { port: number; words?: boolean }) {
  const { t } = useI18n()
  const { show } = useActs()
  const label = t('running.openInBrowser')
  return (
    <button
      className={words ? 'btn primary' : 'rnSite'}
      data-tip={words ? undefined : label}
      aria-label={words ? undefined : label + ': localhost:' + port}
      onClick={() => show(port)}
    >
      <ExternalLink />
      {words ? label : 'localhost:' + port}
    </button>
  )
}
