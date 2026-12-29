import type { AgentTerminal } from '@fledgent/contracts'
import { useI18n } from '../../i18n/I18nProvider'
import { elapsed } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'
import { acts, thinking } from '../running/icons'
import type { Mood } from './model'

/** Here it does not matter how long it has been like this. */
const quiet: Mood[] = ['working', 'starting', 'open']

/** One line about this moment: the current step, a question, or how long the agent has rested. */
export function Doing({
  x,
  mood,
  fresh,
  by,
}: {
  x: AgentTerminal
  mood: Mood
  fresh?: boolean
  /** Who wants it, when that is not the user. */
  by?: string
}) {
  const { t } = useI18n()
  const since = x.ended?.at ?? (x.look?.since || x.since)
  const time = useMoment((now) => (quiet.includes(mood) ? '' : elapsed(t, now - since)))
  if (mood === 'working') {
    const step = x.look?.doing
    const Icon = step ? acts[step.act] : thinking
    return (
      <span className="tmDoing" data-mood={mood}>
        <Icon />
        <span className="cut">
          {by && by + ' · '}
          {step?.label || t(step ? `running.act_${step.act}` : 'running.thinking')}
        </span>
      </span>
    )
  }
  const done = fresh || x.run?.ended?.how === 'done'
  const word = done ? t('terminals.done') : t(`terminals.mood_${mood}`)
  return (
    <span className="tmDoing" data-mood={mood} data-fresh={fresh}>
      <span className="cut">
        {by && by + ' · '}
        {word}
        {time && ' · ' + time}
      </span>
    </span>
  )
}
