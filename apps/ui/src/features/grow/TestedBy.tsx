import type { Client } from '@fledgent/contracts'
import { ClientPicker } from '../../components/ClientPicker'
import { useI18n } from '../../i18n/I18nProvider'

/** Which client answers the questions of a test. The price beside it names the only one there is. */
export function TestedBy({
  ready,
  client,
  choose,
}: {
  /** The ones that can be started on this machine. */
  ready: Client[]
  client: Client
  choose: (client: Client) => void
}) {
  const { t } = useI18n()
  if (ready.length < 2) return null
  const label = t('review.testedBy')
  return (
    <div className="reviewClient">
      <span>{label}</span>
      <ClientPicker look="names" label={label} list={ready} client={client} choose={choose} />
    </div>
  )
}
