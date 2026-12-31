import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { escapeKey } from '../lib/keys'
import { Layer } from './Layer'

/** A dialog with a title and a button to close it. */
export function Modal({
  close,
  busy = false,
  title,
  name,
  instead,
  children,
}: {
  close: () => void
  /** Something is on its way that has to come to an end first. */
  busy?: boolean
  title: string
  /** A class for what only this dialog has. */
  name?: string
  instead?: boolean
  children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <Layer label={title} name={name} instead={instead} close={() => !busy && close()}>
      <div className="dialogTop">
        <h2>{title}</h2>
        <button
          className="iconBtn small"
          type="button"
          aria-label={t('common.close')}
          data-tip={t('common.close') + ' · ' + escapeKey}
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </div>
      <div className="dialogBody">{children}</div>
    </Layer>
  )
}
