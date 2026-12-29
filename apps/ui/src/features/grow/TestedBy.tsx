import { clients, type Client } from '@fledgent/contracts'
import { Choices } from '../../components/Choices'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'

/** Which client answers the questions of a test. */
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
  return (
    <div className="reviewClient">
      <span>{t('review.testedBy')}</span>
      <Choices
        label={t('review.testedBy')}
        chosen={client}
        choose={choose}
        items={ready.map((id) => ({
          id,
          name: (
            <>
              <Logo index={clients.indexOf(id)} />
              <span>{names[id]}</span>
            </>
          ),
        }))}
      />
    </div>
  )
}
