import type { AgentIcon, AgentTerminal } from '@fledgent/contracts'
import { Check, Power } from 'lucide-react'
import { memo, useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { roughly } from '../../lib/elapsed'
import { useMoment } from '../../lib/useSecond'
import { acts as signs, thinking } from '../running/icons'
import { lastPart } from '../../lib/paths'
import { WaitingMessages } from '../messages/Strip'
import { Facts, Project, Who } from './Facts'
import { moodOf, nameOf, type Mood } from './model'
import { ownerHere } from './owner'
import type { Acts } from './useActs'
import { useNear } from './useNear'
import { Works } from './Works'

/** For how long it has been like this. */
export function Ago({ since }: { since: number }) {
  const { t } = useI18n()
  return <time>{useMoment((now) => roughly(t, now - since))}</time>
}

/** One line: the question, the step at this moment, or what was asked for last. */
export function Says({
  mood,
  step,
  prompt,
  question,
  title,
  fresh,
  by,
}: {
  mood: Mood
  step?: NonNullable<AgentTerminal['look']>['doing']
  prompt?: string | null
  question?: string
  title: string
  fresh?: boolean
  by?: string
}) {
  const { t } = useI18n()
  const works = mood === 'working',
    Icon = fresh
      ? Check
      : works || (mood === 'waiting' && step)
        ? step
          ? signs[step.act]
          : thinking
        : undefined
  // The name of a file is enough here. The whole path is in the hint.
  const file = step && (step.act === 'edit' || step.act === 'read')
  const about = step?.label
    ? file
      ? lastPart(step.label)
      : step.label
    : step && t(`running.act_${step.act}`)
  const asked = prompt && prompt !== title ? prompt : undefined
  const text =
    mood === 'waiting'
      ? (question ?? about ?? asked ?? t('terminals.waitsForYou'))
      : works
        ? (about ?? t('running.thinking'))
        : fresh
          ? [t('terminals.answered'), asked].filter(Boolean).join(' · ')
          : (asked ?? t(`terminals.mood_${mood}`))
  return (
    <span
      className="slSays"
      data-mood={mood}
      data-fresh={fresh}
      title={mood === 'waiting' ? text : step?.label || text}
    >
      {Icon && <Icon />}
      <span className="cut">
        {by && by + ' · '}
        {text}
      </span>
    </span>
  )
}

/** A session in the app that goes on. Its row says what the agent does without opening it. */
export const SessionRow = memo(function SessionRow({
  x,
  on,
  current,
  task,
  fresh,
  project,
  icon,
  motionIndex,
  open,
  toggle,
  acts,
}: {
  x: AgentTerminal
  /** It is on the page, or a part of its work is. */
  on: boolean
  current: boolean
  task?: string
  /** It has finished while nobody was looking. */
  fresh: boolean
  /** Named only where the list has several projects. */
  project?: string
  icon?: AgentIcon
  motionIndex?: number
  open: boolean
  toggle: (name: string) => void
  acts: Acts
}) {
  const { t } = useI18n()
  const mood = useMoment(() => moodOf(x)),
    title = nameOf(x)
  const owner = useMemo(() => ownerHere(acts, x), [acts, x])
  const [near, comes] = useNear()
  return (
    <div className="slEntry" data-on={on} data-mood={mood}>
      <div className="slLine" {...comes}>
        <button className="slRow" aria-current={current || undefined} onClick={() => acts.choose(x.id)}>
          <Who {...{ x, mood, fresh, icon, motionIndex }} />
          <span>
            <span className="slTop">
              <b title={title}>{title}</b>
              <Ago since={x.look?.since || x.since} />
            </span>
            <span className="slBelow">
              {project && <Project client={x.client} name={project} color={icon?.color} />}
              <Says
                {...{ mood, title, fresh }}
                step={x.look?.doing}
                prompt={x.look?.prompt}
                question={x.look?.asks?.questions[0]?.text}
                by={x.memberName ? x.memberName + ' · ' + names[x.client] : x.run && 'Fledgent'}
              />
              <Facts look={x.look} />
              <WaitingMessages x={x} />
            </span>
          </span>
        </button>
        {near && !x.run && (
          <span className="slActs">
            <button
              className="iconBtn small"
              data-tip={t('terminals.end')}
              aria-label={t('terminals.end') + ': ' + title}
              onClick={() => acts.end(x.id)}
            >
              <Power />
            </button>
          </span>
        )}
      </div>
      {on && <Works owner={owner} at={task} open={open} toggle={() => toggle(x.id)} />}
    </div>
  )
})
