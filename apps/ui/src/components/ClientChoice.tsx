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
  const here = clientsHere({ available: machine?.clients })
  // The only one there is needs no question.
  if (here.length === 1) return null
  if (!here.length) return <MissingClient label={label} install={install} />
  return (
    <div className="formPart">
      <span className="formName">{label}</span>
      <Choices
        name="wide clientSeg"
        label={label}
        items={here.map((c) => ({ id: c, name: <ClientLogo c={c} /> }))}
        chosen={chosen}
        choose={choose}
      />
    </div>
  )
}

export function MissingClient({
  label,
  install,
  signIn,
  checking,
}: {
  label: string
  install?: () => void
  signIn?: string
  checking?: boolean
}) {
  const { t } = useI18n()
  return (
    <div className="formPart">
      <span className="formName">{label}</span>
      <small data-tone={checking ? undefined : 'ask'}>
        {t(checking ? 'setup.getChecking' : signIn ? 'setup.getNotSignedIn' : 'common.noClient')}
      </small>
      {!checking && install && (
        <button type="button" className="btn small" onClick={install}>
          <Download />
          {signIn ? t('setup.getSigning', { client: signIn }) : t('setup.getOne')}
        </button>
      )}
    </div>
  )
}
