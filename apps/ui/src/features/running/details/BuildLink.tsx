import { ExternalLink } from 'lucide-react'
import { useI18n } from '../../../i18n/I18nProvider'

/** The page about something on GitHub or another site, in the browser of the user. */
export function BuildLink({
  name,
  url,
  words,
  site = 'GitHub',
}: {
  name: string
  url: string
  words?: boolean
  site?: string
}) {
  const { t } = useI18n()
  const label = t('builds.openIt', { name, site })
  return (
    <a
      className={words ? 'btn primary flex' : 'iconBtn small'}
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={words ? undefined : label}
      data-tip={words ? undefined : t('builds.open', { site })}
    >
      <ExternalLink />
      {words && t('builds.open', { site })}
    </a>
  )
}
