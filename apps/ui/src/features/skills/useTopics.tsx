import type { Topic, TopicShare } from '@fledgent/contracts'
import type { SideTopic } from '../../components/shelf/SideTopics'
import { useI18n } from '../../i18n/I18nProvider'
import { topicIcons } from '../../lib/kit'
import { Trend } from './Trend'

const lastWeek = (s: TopicShare) => s.weekly.at(-1) ?? 0

/** What people install by topic. */
export function useTopics(shares: TopicShare[] = []): SideTopic<Topic>[] {
  const { t, fmt } = useI18n()
  const top = Math.max(...shares.map(lastWeek), 1)
  return shares.map((s) => {
    const name = t(`skills.topic_${s.topic}`)
    return {
      id: s.topic,
      icon: topicIcons[s.topic],
      name,
      value: fmt.compact(lastWeek(s)),
      share: lastWeek(s) / top,
      label: t('skills.topicLine', {
        topic: name,
        installs: fmt.number(lastWeek(s)),
        skills: fmt.number(s.skills),
      }),
      extra: <Trend weekly={s.weekly} label={name} />,
    }
  })
}
