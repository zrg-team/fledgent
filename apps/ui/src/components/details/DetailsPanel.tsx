import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { escapeKey } from '../../lib/keys'
import { useCloseKey } from '../../lib/useCloseKey'
import { Beside } from './Beside'

/** Everything about one thing, to the right of the page. */
export function DetailsPanel({
  of,
  name = '',
  close,
  children,
}: {
  /** What it is about. Another one starts at the top again. */
  of: string
  /** A class for what only these details have. */
  name?: string
  close: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  useCloseKey(close)
  return (
    <Beside name="detailsPanel" label={t('map.details')}>
      <button
        className="iconBtn small detailsClose"
        data-tip={t('map.closeDetails') + ' · ' + escapeKey}
        aria-label={t('map.closeDetails')}
        onClick={close}
      >
        <X />
      </button>
      <div className={'inspector ' + name} key={of}>
        {children}
      </div>
    </Beside>
  )
}
