import { mainAgent, type TeamAnswer, type TeamMember, type TeamQuestion } from '@fledgent/contracts'
import {
  Copy,
  Ellipsis,
  MessageCircleQuestionMark,
  Reply as ReplyIcon,
  Terminal,
  UserRound,
  Check,
} from 'lucide-react'
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { AgentAvatar } from '../agents/AgentAvatars'
import { Markdown } from '../terminals/Markdown'
import type { QuestionProps } from './Composer'
import { MemberIcon } from './MemberIcon'
import { activityGroups, answerContent, vote } from './questionModel'
import { QuestionTasks } from './QuestionTasks'

type ChatProps = QuestionProps & {
  /** Opens the closed session of an answer again, where that is possible. */
  reopen?: (answer: TeamAnswer) => ((trigger: HTMLButtonElement) => Promise<void>) | undefined
  selectedSession?: string
  sessionOf: (answer: TeamAnswer) => string | undefined
  openSession: (answer: TeamAnswer, trigger: HTMLButtonElement) => void
}

type Props = {
  answer: TeamAnswer
  showContext?: boolean
  member?: TeamMember
  round: TeamQuestion
  props: ChatProps
}

// Use the same color for a teammate in the header, the timeline and the typing indicator.
export function tone(m: TeamMember | undefined, props: QuestionProps) {
  const colors = ['--caution', '--term-violet', '--level-simple', '--level-usual', '--danger']
  const index = Math.max(0, m ? props.book.members.indexOf(m) : 0)
  return {
    '--voice': 'var(' + colors[index % colors.length] + ')',
  } as CSSProperties
}

export function Portrait({
  member,
  main,
  props,
}: {
  member?: TeamMember
  /** It is the agent of the project itself. */
  main?: boolean
  props: QuestionProps
}) {
  const { t } = useI18n()
  if (!member)
    return (
      <span className="chatPortrait">
        {props.setup || main ? <AgentAvatar id={props.ctx.a.id} /> : <UserRound />}
      </span>
    )
  return (
    <button
      type="button"
      className="chatPortrait"
      style={tone(member, props)}
      aria-label={t('questions.target', { name: member.name })}
      title={t('questions.target', { name: member.name })}
      onClick={() => props.mention?.current?.(member)}
    >
      <MemberIcon project={props.ctx.a} member={member} size={40} bust />
    </button>
  )
}

/** A name in the shared typing bubble opens the same session as the icon on a reply. */
export function SessionLink({
  answer,
  props,
  children,
  inline,
  reopen = props.reopen?.(answer),
}: {
  answer: TeamAnswer
  props: ChatProps
  children?: ReactNode
  inline?: boolean
  reopen?: (trigger: HTMLButtonElement) => Promise<void>
}) {
  const { t } = useI18n()
  const { ctx } = props
  const [missing, setMissing] = useState<string>()
  const [opening, wait] = useState(false)
  const id = props.sessionOf(answer)
  if (!id && !reopen)
    return inline ? children : children ? <span className="typingBubble">{children}</span> : null
  const label = t('questions.openSession', { name: answer.name })
  async function open(session: string | undefined, trigger: HTMLButtonElement) {
    if (!session) {
      if (!reopen || opening) return
      wait(true)
      try {
        await reopen(trigger)
      } catch (error) {
        if (trigger.isConnected) ctx.fail(error)
      } finally {
        wait(false)
      }
      return
    }
    if (!ctx.terminals.find(session)) await ctx.terminals.refresh()
    if (!ctx.terminals.find(session)) return setMissing(session)
    props.openSession(answer, trigger)
  }
  return (
    <>
      <button
        type="button"
        className={
          inline
            ? 'typingName'
            : children
              ? 'typingBubble chatSession'
              : 'iconBtn small chatSession'
        }
        aria-label={label}
        aria-expanded={!!id && props.selectedSession === id}
        aria-busy={opening || undefined}
        disabled={opening}
        data-tip={label}
        data-tip-detail={names[answer.client]}
        onClick={(e) => void open(id, e.currentTarget)}
      >
        {children}
        {!inline && <Terminal aria-hidden />}
      </button>
      {missing && missing === id && <small role="status">{t('questions.missing')}</small>}
    </>
  )
}

const typingDots = (
  <i className="typingDots" aria-hidden>
    <i />
    <i />
    <i />
  </i>
)

export function Typing({
  props,
  people,
  active,
}: {
  props: ChatProps
  people: Map<string, TeamMember>
  active: TeamAnswer[]
}) {
  const { t } = useI18n()
  const groups = activityGroups(active)
  if (!groups.length) return null
  if (active.length === 1) {
    const [a] = active
    const member = people.get(a.member)
    return (
      <div className="typing" role="status">
        <div
          className="typingMember"
          data-waiting={a.waiting || undefined}
          style={tone(member, props)}
        >
          <Portrait member={member} main={a.member === mainAgent} props={props} />
          <SessionLink answer={a} props={props}>
            <span className="cut">{t(groups[0].key, { name: a.name, count: 1 })}</span>
            {groups[0].dots && typingDots}
          </SessionLink>
        </div>
      </div>
    )
  }

  // A permission prompt must stay actionable even while the others are typing.
  return (
    <div className="typing" role="status">
      <div className="chatFaces typingFaces">
        {active.slice(0, 4).map((a) => (
          <Portrait
            key={a.member}
            member={people.get(a.member)}
            main={a.member === mainAgent}
            props={props}
          />
        ))}
        {active.length > 4 && <span className="chatPortrait">+{active.length - 4}</span>}
      </div>
      <div className="typingBubble typingGroup">
        {groups.map(({ key, answers: group, dots }) => {
          // Keep the position of the names in the localized sentence.
          const [before, after] = t(key, { name: '{name}', count: group.length }).split('{name}')
          return (
            <div key={key} data-waiting={group[0].waiting || undefined}>
              {before}
              {group.map((a, i) => (
                <Fragment key={a.member}>
                  {i > 0 && ', '}
                  <span className="typingMember" style={tone(people.get(a.member), props)}>
                    <SessionLink answer={a} props={props} inline>
                      {a.name}
                    </SessionLink>
                  </span>
                </Fragment>
              ))}
              {after}
              {dots && typingDots}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Reply({ answer, member, round, props, showContext }: Props) {
  const { t, fmt } = useI18n()
  const { ctx, book, tasks } = props
  const [more, setMore] = useState(false)
  const [copied, setCopied] = useState(false)
  const { state } = answer
  const done = state === 'done'
  const live = state === 'working' && !!answer.partial
  const summary = done && round.mode === 'summary'
  const side = !summary && vote(answer)
  const text = live ? answer.partial : summary ? (answer.text?.trim() ?? '') : answerContent(answer)
  const at = answer.at ?? round.at
  const main = answer.member === mainAgent
  const direct = () => {
    if (member) props.mention?.current?.(member)
  }
  if (!done && !live)
    return (
      <div className="messageProblem">
        <b>{answer.name}</b>
        <span>
          {state === 'skipped' && props.setup
            ? t('team.draftUnavailable', { client: names[answer.client] })
            : state === 'skipped'
              ? t(
                  answer.text === 'clientChanged'
                    ? 'questions.changedClient'
                    : 'questions.unavailable',
                )
              : t(state === 'stopped' ? 'questions.stopped' : 'questions.failed')}
        </span>
        <SessionLink answer={answer} props={props} />
        {props.work?.result(round, answer)}
      </div>
    )
  return (
    <article
      className="asked"
      data-s={state}
      aria-busy={live || undefined}
      data-waiting={answer.waiting || undefined}
      style={tone(member, props)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && more) {
          e.stopPropagation()
          setMore(false)
        }
      }}
    >
      <Portrait {...{ member, props }} main={main} />
      <div className="messageBody">
        <header className="replyWho">
          <b className="cut">{answer.name}</b>
          <span className="cut">
            {props.setup
              ? ctx.a.name
              : props.work
                ? names[answer.client]
                : member?.title || (!member && t('questions.removed'))}
          </span>
          <time title={fmt.time(at)}>{fmt.clock(at)}</time>
          {answer.local && <small title={t('questions.localHint')}>{t('questions.local')}</small>}
          <SessionLink answer={answer} props={props} />
          {done && (
            <div className="messageActions">
              {member && (
                <button
                  type="button"
                  className="iconBtn small"
                  onClick={direct}
                  data-tip={t('questions.reply')}
                  aria-label={t('questions.reply')}
                >
                  <ReplyIcon />
                </button>
              )}
              <button
                type="button"
                className="iconBtn small"
                onClick={() => {
                  ctx.copy(answer.text ?? '')
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1400)
                }}
                data-tip={t('questions.copy')}
                aria-label={t('questions.copy')}
              >
                {copied ? <Check /> : <Copy />}
              </button>
              <button
                type="button"
                className="iconBtn small moreMessage"
                onClick={() => setMore(!more)}
                aria-expanded={more}
                aria-label={t('questions.tools')}
                data-tip={t('questions.tools')}
              >
                <Ellipsis />
              </button>
            </div>
          )}
        </header>
        <div className="answerText">
          {showContext && (
            <div className="replyContext" title={round.text}>
              <ReplyIcon />
              <span className="cut">{round.text}</span>
            </div>
          )}
          {side && (
            <span className="oldVote" data-vote={side}>
              {t(`questions.${side}`)}
            </span>
          )}
          {summary ? (
            <Summary text={text ?? ''} />
          ) : (
            text && <Markdown text={text} trailing={live && !answer.waiting && typingDots} />
          )}
        </div>
        {done && props.work?.result(round, answer)}
        {done && (
          <footer hidden={!more}>
            <QuestionTasks {...{ answer, round, ctx, book, tasks }} />
          </footer>
        )}
      </div>
    </article>
  )
}

function Summary({ text }: { text: string }) {
  const { t } = useI18n()
  const lines = text.split(/\r?\n/)
  const decision = lines.pop()
  return (
    <>
      {!!lines.length && <Markdown text={lines.join('\n').trim()} />}
      <div className="decide">
        <b className="flex">
          <MessageCircleQuestionMark />
          {t('questions.deciding')}
        </b>
        {decision && <Markdown text={decision} />}
      </div>
    </>
  )
}
