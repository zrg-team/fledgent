import { clients, type TeamMember, type View } from '@fledgent/contracts'
import {
  Activity,
  Circle,
  ListPlus,
  MessageCircle,
  MessageCircleQuestionMark,
  Shirt,
  Sparkles,
} from 'lucide-react'
import { memo } from 'react'
import { Logo } from '../../components/Logo'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { Ago } from '../terminals/SessionRow'
import { Picture } from './Picture'
import { AllSessions, SessionSign } from './SessionSign'
import { askLater, fewOf, goesOn, stateOf, type OpenSession, type Sessions } from './sessions'
import { stage, type Dialog, type Status } from './Team'

const none: Sessions[string] = { total: 0, list: [] }

/** A member in the list of the team: who it is, what it does, and its latest sessions. */
export const Card = memo(function Card({
  project,
  m,
  i,
  many,
  hidden,
  open,
  select,
  ask,
  updateWithAI,
  show,
  status,
  sessions: { total, list } = none,
  openSession,
  canGive,
}: {
  project: View
  m: TeamMember
  i: number
  many: boolean
  hidden: boolean
  open: boolean
  select: (id?: string) => void
  ask: (id: string) => void
  updateWithAI?: (id: string) => void
  show: (d: Dialog) => void
  status: Status
  sessions?: Sessions[string]
  openSession: OpenSession
  canGive: boolean
}) {
  const { t } = useI18n()
  const Icon = { working: Activity, waiting: MessageCircleQuestionMark, free: Circle }[status.state]
  // The session says it already.
  const said = !!status.id
  // Every card has room for four lines, so a team stays easy to compare.
  const room = many ? 1 : said ? 4 : 3,
    all = many || total <= room,
    few = fewOf(list, all ? room : room - 1)
  return (
    <article hidden={hidden} data-s={status.state} className={'person' + (open ? ' selected' : '')}>
      <button className="open" aria-pressed={open} onClick={() => select(open ? undefined : m.id)}>
        {many ? (
          <Picture member={m} project={project} size={30} />
        ) : (
          <>
            <span className="mark">
              {m.client && (
                <>
                  <Logo index={clients.indexOf(m.client)} />
                  {names[m.client]}
                </>
              )}
            </span>
            <span className="memberStage" data-s={status.state} style={stage(m, i)}>
              <Picture member={m} project={project} size={140} />
            </span>
          </>
        )}
        <span className="about">
          <b className="cut">{m.name}</b>
          <span className="job cut">{m.title || t('team.norole')}</span>
        </span>
        {!said && (
          <span className="now" data-s={status.state}>
            <Icon size={15} />
            <span className="cut" title={status.title}>
              {status.title || t(`team.${status.state}`)}
            </span>
          </span>
        )}
      </button>
      {few.length > 0 && (
        <div
          className="lately"
          data-first={said}
          role="group"
          aria-label={t('team.sessionsOf', { name: m.name })}
        >
          {few.map((s) => {
            const title = s.title ?? t('running.untitled')
            return (
              <button
                key={s.id}
                data-s={stateOf(s)}
                title={title}
                onClick={() => openSession(m.id, s)}
              >
                <SessionSign s={s} label={goesOn(s) ? t(`terminals.mood_${s.mood}`) : undefined} />
                <span className="cut">{title}</span>
                <Ago since={s.at} />
              </button>
            )
          })}
          {!all && (
            <button className="rest" onClick={() => openSession(m.id, list[0]!, true)}>
              <AllSessions total={total} asks={askLater(list, few)} />
            </button>
          )}
        </div>
      )}
      <div className="quick">
        <button
          type="button"
          className="iconBtn"
          data-tip={t('team.updateWithAI')}
          aria-label={t('team.updateWithAI') + ' · ' + m.name}
          disabled={!updateWithAI}
          onClick={() => updateWithAI?.(m.id)}
        >
          <Sparkles aria-hidden />
        </button>
        {!many && (
          <>
            <button
              className="iconBtn"
              data-tip={t('team.ask')}
              aria-label={t('team.ask') + ' ' + m.name}
              onClick={() => ask(m.id)}
            >
              <MessageCircle />
            </button>
            {canGive && (
              <button
                className="iconBtn"
                data-tip={t('team.give')}
                aria-label={t('team.give')}
                onClick={() => show({ kind: 'give', id: m.id })}
              >
                <ListPlus />
              </button>
            )}
            <button
              className="iconBtn"
              data-tip={t('team.dress')}
              aria-label={t('team.dress')}
              onClick={() => show({ kind: 'dress', id: m.id })}
            >
              <Shirt />
            </button>
          </>
        )}
      </div>
    </article>
  )
})
