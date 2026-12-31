import { useI18n } from '../../../i18n/I18nProvider'
import { nameOfSource, type Source } from '../../terminals/source'
import { Talk } from '../../terminals/Talk'
import type { MessageMatch } from '../nodes'

/** Running supplies its own search, so show the selected row without a second search panel. */
export function SessionTalk({
  from,
  ended,
  works,
  match,
}: {
  from?: Source
  ended: boolean
  works?: number
  match?: MessageMatch
}) {
  const { t } = useI18n()
  if (!from) return <p className="rnNoText">{t('tidy.preparing')}</p>
  const of = nameOfSource(from)
  return (
    <div className="rnTalk">
      <Talk key={of} from={from} works={works} ended={ended} find={match && { of, ...match }} />
    </div>
  )
}
