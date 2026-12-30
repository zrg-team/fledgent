import type { Client } from '@fledgent/contracts'
import { CheckCircle2, Coins, MessagesSquare, Sparkles, StickyNote } from 'lucide-react'
import type { ReactNode } from 'react'
import { More } from '../../../components/More'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import type { Effort } from './model'

/** What a look takes and what is sent, before the user says yes to it. */
export function TidyStart({
  effort: e,
  all,
  found,
  auto,
  client,
  who,
  start,
}: {
  effort: Effort
  /** It is about all places, of which only those with something new are looked at. */
  all: boolean
  /** Whether there are suggestions. Without them, everything is in order. */
  found: boolean
  /** What the look finds is made at once. */
  auto: boolean
  /** The one that is asked about everything. Without one, each agent is asked about its own. */
  client?: Client
  who: ReactNode
  start: () => void
}) {
  const { t, fmt } = useI18n()
  const theirs = e.theirs.map(({ client, count }) => (
    <p key={client} className="tidyQuiet">
      {t('tidy.theirs', { count, client: names[client] })}
    </p>
  ))
  if (!e.own)
    return (
      <section className="tidyStart">
        <p className="tidyQuiet">{t('tidy.few')}</p>
        {theirs}
      </section>
    )
  const asked = client ?? (e.clients.length === 1 ? e.clients[0] : undefined)
  const news = e.fresh > 0,
    clean = !found && !news && !e.missed
  const ask = (
    <div className="tidyStart">
      <ul className="tidyEffort">
        <li>
          <StickyNote />
          <span>
            <b>{t('memory.count', { count: e.notes })}</b>
            {all && ' ' + t('tidy.inPlaces', { count: e.places })}
          </span>
        </li>
        <li>
          <MessagesSquare />
          {t('tidy.questions', { count: e.questions })}
        </li>
        <li>
          <Coins />
          {t('tidy.tokens', { count: fmt.number(e.tokens) })}
        </li>
      </ul>
      {theirs}
      {who}
      <button className={news ? 'btn primary' : 'btn'} onClick={start}>
        <Sparkles />
        {t(e.at ? 'tidy.again' : 'tidy.start')}
      </button>
      <small>
        {asked ? t('tidy.sends', { client: names[asked] }) : t('tidy.sendsOwn')}
        {!auto && ' ' + t('tidy.notYet')}
      </small>
    </div>
  )
  return (
    <section className="tidyStart">
      {e.at > 0 && (
        <div className="tidyLast">
          {clean && (
            <b>
              <CheckCircle2 />
              {t('tidy.clean')}
            </b>
          )}
          <p className="tidyQuiet">
            {[
              t('tidy.last', { time: fmt.time(e.at) }),
              news ? t('tidy.fresh', { count: e.fresh }) : !e.missed && t('tidy.freshNone'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      )}
      {news ? ask : !all && <More title={t('tidy.again')}>{ask}</More>}
    </section>
  )
}
