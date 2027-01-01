import { ExternalLink } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useActs } from './acts'

/** The address of something that answers on this computer. A click opens it in the browser. */
export function SiteLink({ port, words, small }: { port: number; words?: boolean; small?: boolean }) {
  const { t } = useI18n()
  const { show } = useActs()
  const label = t('running.openInBrowser')
  const address = 'localhost:' + port
  return (
    <button
      className={words ? 'btn primary' : small ? 'iconBtn small' : 'rnSite'}
      data-tip={words ? undefined : small ? label + ': ' + address : label}
      aria-label={words ? undefined : label + ': ' + address}
      onClick={() => show(port)}
    >
      <ExternalLink />
      {words ? label : !small && address}
    </button>
  )
}
