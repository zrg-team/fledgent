import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type SideTopic<Id extends string> = {
  id: Id
  icon: LucideIcon
  name: string
  /** The number at the end of the line. */
  value: string
  /** How long the bar is, from 0 to 1. */
  share: number
  /** The whole line as one sentence, for screen readers. */
  label: string
  extra?: ReactNode
}
type Props<Id extends string> = {
  title: string
  /** The choice of all topics together. */
  all: string
  topics: SideTopic<Id>[]
  chosen?: Id
  choose: (id?: Id) => void
}

/** Topics with a bar each. A topic is also a filter for the list next to it. */
export function SideTopics<Id extends string>({
  title,
  note,
  all,
  topics,
  chosen,
  choose,
}: Props<Id> & { note: string }) {
  return (
    <div className="card shelfTopics" role="region" aria-label={title}>
      <h2>{title}</h2>
      <small>{note}</small>
      <button className="allTopics" aria-pressed={!chosen} onClick={() => choose()}>
        {all}
      </button>
      {topics.map(({ id, icon: Icon, name, value, share, label, extra }) => (
        <div className="topicRow" key={id} data-on={chosen === id}>
          <button
            aria-pressed={chosen === id}
            aria-label={label}
            onClick={() => choose(chosen === id ? undefined : id)}
          >
            <span className="topicName">
              <Icon />
              <span>{name}</span>
              <b>{value}</b>
            </span>
            <span className="topicBar">
              <i style={{ width: (share && Math.max(1, share * 100)) + '%' }} />
            </span>
          </button>
          {extra}
        </div>
      ))}
    </div>
  )
}

/** The same choice as a list, where the topics have no room beside the cards. */
export function TopicSelect<Id extends string>({ title, all, topics, chosen, choose }: Props<Id>) {
  return (
    <select
      className="topicSelect"
      aria-label={title}
      value={chosen ?? ''}
      onChange={(e) => choose(topics.find(({ id }) => id === e.target.value)?.id)}
    >
      <option value="">{all}</option>
      {topics.map(({ id, name, value }) => (
        <option key={id} value={id}>
          {name} ({value})
        </option>
      ))}
    </select>
  )
}
