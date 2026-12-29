import { clients, type Client } from '@fledgent/contracts'
import { Bot } from 'lucide-react'
import { Logo } from '../../../components/Logo'
import { Pick } from '../../../components/Pick'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { inOrder } from '../model'

/** Which client compares the memories. Without a choice, each agent gets its own. */
export function TidyWho({
  here,
  chosen,
  choose,
}: {
  /** Those on this computer. */
  here: readonly Client[]
  chosen?: Client
  choose: (client?: Client) => void
}) {
  const { t } = useI18n()
  if (here.length < 2) return null
  return (
    <div className="tidyWho">
      <span>{t('tidy.who')}</span>
      <Pick<Client | ''>
        label={t('tidy.who')}
        align="right"
        chosen={chosen ?? ''}
        choose={(id) => choose(id || undefined)}
        items={[
          { id: '', name: t('tidy.whoOwn'), mark: <Bot /> },
          ...inOrder(here).map((id) => ({
            id,
            name: names[id],
            mark: <Logo index={clients.indexOf(id)} />,
          })),
        ]}
      />
    </div>
  )
}
