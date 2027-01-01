import type { Client, Machine } from '@fledgent/contracts'
import { Download } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { clientsHere } from '../lib/here'
import { Choices } from './Choices'
import { ClientLogo } from './ClientLogo'

/** The client of a new project, as a part of a form. The app suggests one of those on this computer. */
export function ClientChoice({
  label,
  machine,
  chosen,
  choose,
  install,
}: {
  label: string
  /** Missing until this computer has been looked at. */
  machine?: Machine
  chosen?: Client
  choose: (c: Client) => void
  /** Leads to where the first one is installed. */
  install?: () => void
}) {
  const { t } = useI18n()
  const here = clientsHere({ available: machine?.clients })
  // The only one there is needs no question.
  if (here.length === 1) return null
  return (
    <div className="formPart">
      <span className="formName">{label}</span>
      {here.length ? (
        <Choices
          name="wide clientSeg"
          label={label}
          items={here.map((c) => ({ id: c, name: <ClientLogo c={c} /> }))}
          chosen={chosen}
          choose={choose}
        />
      ) : (
        <>
          <small data-tone="ask">{t('common.noClient')}</small>
          {install && (
            <button type="button" className="btn small" onClick={install}>
              <Download />
              {t('setup.getOne')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
