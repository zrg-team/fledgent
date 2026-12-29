import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { SideTopics, type SideTopic, TopicSelect } from './SideTopics'

/** Things to add: their topics with a bar each, and beside them the cards. */
export function Shop<Id extends string>({
  title,
  note,
  all,
  topics,
  chosen,
  choose,
  about,
  found,
  busy = false,
  more,
  children,
}: {
  /** What the topics are about. */
  title: string
  note: string
  /** The choice of all topics together. */
  all: string
  topics: SideTopic<Id>[]
  chosen?: Id
  choose: (topic?: Id) => void
  /** What the open list is about. */
  about: string
  /** How many there are. */
  found: string
  busy?: boolean
  /** Shows the next ones, while there are any. */
  more?: () => void
  /** The cards. */
  children: ReactNode
}) {
  const { t } = useI18n()
  const choice = { title, all, topics, chosen, choose }
  return (
    <div className="shelfShop">
      <SideTopics {...choice} note={note} />
      <section aria-busy={busy}>
        <div className="shopHead">
          <TopicSelect {...choice} />
          <small>{about}</small>
          <small className="push">{found}</small>
        </div>
        <div className="shelfGrid">{children}</div>
        {more && (
          <button className="btn shelfNext" disabled={busy} onClick={more}>
            {t('common.showMore')}
          </button>
        )}
      </section>
    </div>
  )
}
