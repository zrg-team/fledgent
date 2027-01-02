import { mainAgent, type TeamAnswer, type TeamMember, type TeamQuestion } from '@fledgent/contracts'
import {
  ArrowDown,
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  Ellipsis,
  MessagesSquare,
  Paperclip,
  TextAlignStart,
  Trash2,
} from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { chatId } from '../terminals/chatNews'
import { demo, teamRequest } from '../../services/api'
import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import { part } from '../../lib/part'
import { useDismiss } from '../../lib/useDismiss'
import { Skipped, StopReply, useQuestionActions, type QuestionProps } from './Composer'
import { QuestionHistory } from './QuestionHistory'
import { enterChat, leaveChat, transferChat } from './store'
import {
  activeReplies,
  choices,
  mentionRanges,
  pending,
  plan,
  threads,
  timeline,
  vote,
  voters,
  type Vote,
} from './questionModel'
import { Portrait, Reply, Typing, SessionLink } from './Replies'

export { Composer } from './Composer'
const ChatSession = part(() => import('./ChatSession').then((m) => m.ChatSession))
type Members = Map<string, TeamMember>

export function Questions(props: QuestionProps) {
  const { book, question } = props
  const people = useMemo(() => new Map(book.members.map((m) => [m.id, m])), [book.members])
  const setup = !!props.setup
  const groups = useMemo(() => threads(book.questions, setup), [book.questions, setup])
  const rounds = question && groups.get(question)
  if (props.work)
    return props.work.rounds.length ? (
      <Thread rounds={props.work.rounds} {...{ props, people }} />
    ) : null
  return (
    <>
      <QuestionHistory {...{ props, groups, people }} />
      {rounds && <Thread key={question} {...{ props, people, rounds }} />}
    </>
  )
}

function Thread({
  props: base,
  people,
  rounds,
}: {
  props: QuestionProps
  people: Members
  rounds: TeamQuestion[]
}) {
  const { t, fmt } = useI18n()
  const [removing, remove] = useState(false)
  const [folded, fold] = useState<Set<string>>(new Set())
  const actions = useQuestionActions(base)
  const root = rounds[0]
  /** Beside a work, the chats with all its agents are one conversation. Else there is only one. */
  const chatOf = (round: TeamQuestion) => round.parent ?? round.id
  const roots = [...new Set(rounds.map(chatOf))]
  const { watchChat } = base.ctx.terminals
  const watched = roots.map((question) => chatId({ agent: base.ctx.a.id, question })).join(' ')
  useEffect(() => {
    if (base.setup) return
    watchChat(watched)
    return () => watchChat(undefined)
  }, [watched, watchChat, !!base.setup])
  const latestRound = useRef(rounds[0])
  const transferred = useRef(false)
  latestRound.current = rounds.at(-1)!
  useEffect(() => {
    // The sessions of a work stay open like all others, so nothing has to keep them.
    if (base.work) return
    if (root.live && root.mode !== 'describe') enterChat(base.ctx, root.id)
    return () => {
      const turn = latestRound.current
      if (!turn.live) return
      if (transferred.current) transferChat(base.ctx, root.id, turn.id)
      else leaveChat(base.ctx, root.id, turn.id)
    }
  }, [base.ctx.a.id, root.id])
  const last = rounds.findLast((x) => x.mode !== 'summary') ?? root
  const active = rounds.some((x) => x.answers.some(pending))
  const latest = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const count = useRef(rounds.length)
  const [below, setBelow] = useState(false)
  useLayoutEffect(() => {
    // Follow incoming replies only while the reader is at the end. Sending a
    // new message returns to the live conversation.
    if (count.current < rounds.length) following.current = true
    if (following.current) latest.current?.scrollIntoView({ block: 'end' })
    count.current = rounds.length
  }, [rounds])
  useEffect(() => {
    const end = latest.current
    const pane = end?.closest('.questionScroll')
    if (!end || !pane) return
    // Sending clears the draft and can change the height of the composer.
    const size = new ResizeObserver(() => {
      if (following.current) pane.scrollTop = pane.scrollHeight
    })
    size.observe(pane)
    const observer = new IntersectionObserver(([entry]) => setBelow(!entry.isIntersecting), {
      root: pane,
      rootMargin: '0px 0px 36px',
    })
    observer.observe(end)
    return () => {
      observer.disconnect()
      size.disconnect()
    }
  }, [])
  const participants = useMemo(() => {
    const members = new Map<string, TeamMember>()
    for (const round of rounds)
      for (const answer of round.answers) {
        const m = people.get(answer.member)
        if (m && answer.state !== 'skipped') members.set(m.id, m)
      }
    return [...members.values()]
  }, [rounds, people])

  const lines = useMemo(() => timeline(rounds), [rounds])
  const sessions = new Map<string, TeamAnswer>()
  const seats = new Map<TeamAnswer, TeamQuestion>()
  const seatOf = (answer: TeamAnswer) => {
    const round = seats.get(answer)
    return base.work && round ? chatOf(round) + '/' + answer.member : answer.member
  }
  for (const round of rounds)
    for (const answer of round.answers) {
      seats.set(answer, round)
      if (answer.session) sessions.set(seatOf(answer), answer)
    }
  // A saved chat can outlive its processes. Refresh on attachment, not on
  // every streamed word, and only show controls for terminals that still exist.
  const attached = [...sessions.values()].map((a) => a.session).join(',')
  useEffect(() => {
    if (attached && !demo) void base.ctx.terminals.refresh()
  }, [attached])
  // A live reply carries its own dots. Keep the separate, clickable prompt for
  // approvals and for a reply hidden by collapsing its question.
  const working = activeReplies(rounds).filter(
    (answer) =>
      !answer.partial ||
      answer.waiting ||
      rounds.some((r) => folded.has(r.id) && r.answers.includes(answer)),
  )
  const menu = useRef<HTMLDivElement>(null)
  const [details, showDetails] = useState(false)
  // One native conversation can move to another terminal after the old process exits.
  // Earlier replies and an open side panel follow the same member in this chat.
  const [resumed, setResumed] = useState<string>()
  function sessionOf(answer: TeamAnswer) {
    if (resumed && base.ctx.terminals.list.some((x) => x.id === resumed && !x.ended)) return resumed
    if (!answer.session) return answer.run
    const latest = sessions.get(seatOf(answer))
    const id = latest?.client === answer.client ? latest.session : answer.session
    if (!base.ctx.terminals.list.some((x) => x.id === id && !x.ended)) return
    return id
  }
  const [session, setSession] = useState<{
    answer: TeamAnswer
    trigger: HTMLButtonElement
  }>()
  const selectedSession = session && sessionOf(session.answer)
  async function reopen(trigger: HTMLButtonElement) {
    const { ctx } = base
    const { terminal } = await teamRequest<{ terminal: string }>({
      op: 'teamOpenSetup',
      id: ctx.a.id,
      key: root.id,
      turn: last.id,
    })
    if (!trigger.isConnected) return leaveChat(ctx, root.id, last.id)
    setResumed(terminal)
    setSession({ answer: last.answers[0], trigger })
    await ctx.terminals.refresh()
  }
  /** Beside a work, each answer leads to its own session in Sessions, also when that was closed. */
  const reopenWork = (answer: TeamAnswer) => {
    const seat = seats.get(answer)
    if (!base.work || !seat || !answer.session) return
    return async () => {
      const key = chatOf(seat)
      const { terminal } = await teamRequest<{ terminal: string }>({
        op: 'teamOpenSetup',
        id: base.ctx.a.id,
        key,
        turn: rounds.findLast((round) => chatOf(round) === key)!.id,
      })
      base.ctx.openTerminal(terminal)
    }
  }
  function closeSession() {
    setSession(undefined)
    const trigger = session?.trigger
    if (trigger?.isConnected && trigger.offsetWidth) trigger.focus({ preventScroll: true })
    else menu.current?.querySelector('button')?.focus({ preventScroll: true })
  }
  const props = {
    ...base,
    sessionOf,
    selectedSession,
    reopen: reopenWork,
    openSession(answer: TeamAnswer, trigger: HTMLButtonElement) {
      if (base.work) return base.ctx.openTerminal(sessionOf(answer)!)
      showDetails(false)
      if (selectedSession === sessionOf(answer)) closeSession()
      else setSession({ answer, trigger })
    },
  }
  useDismiss(menu, details, () => showDetails(false))
  useEffect(() => showDetails(false), [rounds.length])
  const main = rounds.some((round) => round.answers[0]?.member === mainAgent)
  const group = participants.length + Number(main) > 1
  const roster = [
    ...(main ? [t('terminals.mainAgent')] : []),
    ...participants.map((m) => m.name),
  ].join(', ')
  const [filter, select] = useState<{ round: string; side: Vote }>()
  const sides = voters(last.answers)
  const poll = choices.filter((v) => sides[v].length)
  const filtered = filter?.round === last.id ? filter.side : undefined
  const dayOf = (at: number) => new Date(at).toDateString()
  const today = dayOf(Date.now())
  return (
    <div className="questionReader">
      <div className="roomBar">
        <button
          className="link allQuestions"
          onClick={() => props.show()}
          aria-label={t('questions.all')}
        >
          <ArrowLeft />
        </button>
        <div className="chatFaces">
          {(props.setup || main) && <Portrait props={props} main={main} />}
          {participants.slice(0, 4).map((member) => (
            <Portrait key={member.id} {...{ member, props }} />
          ))}
        </div>
        <div className="roomName">
          <b className="cut">
            {props.setup
              ? root.text
              : props.work
                ? t('work.chat')
                : group
                  ? t('questions.group')
                  : (participants[0]?.name ?? t('questions.solo'))}
          </b>
          <small className="cut" title={roster}>
            {props.setup
              ? props.ctx.a.name + ' · ' + root.answers[0].name
              : group || main
                ? roster
                : (participants[0]?.title ?? t('questions.removed'))}
          </small>
        </div>
        {props.setup && !demo && sessions.size > 0 && (
          <SessionLink
            answer={last.answers[0]}
            props={props}
            reopen={active ? undefined : reopen}
          />
        )}
        {demo && (
          <small className="roomMode" title={t('questions.demo')}>
            {t('questions.sample')}
          </small>
        )}
        <div ref={menu} className="roomMenu">
          <button
            type="button"
            className="iconBtn"
            aria-label={t('questions.details')}
            data-tip={t('questions.details')}
            aria-expanded={details}
            onClick={() => showDetails(!details)}
          >
            <Ellipsis />
          </button>
          <div className="chatOptions" hidden={!details}>
            <b>{t('questions.sessions')}</b>
            <small>{t(demo ? 'questions.demo' : 'questions.projectTools')}</small>
            <p>
              {t(
                props.setup ? 'team.draftHint' : props.work ? 'work.sharing' : 'questions.sharing',
              )}
            </p>
            <div className="roomPeople">
              {participants.map((member) => (
                <div className="roomPerson" key={member.id}>
                  <button
                    className="btn ghost small"
                    onClick={() => {
                      showDetails(false)
                      props.mention?.current?.(member)
                    }}
                  >
                    <span className="cut">@{member.name}</span>
                    <small className="cut">{member.title}</small>
                  </button>
                  {!props.work && sessions.has(member.id) && (
                    <SessionLink answer={sessions.get(member.id)!} props={props} />
                  )}
                </div>
              ))}
            </div>
            {poll.length > 0 && last.answers.filter((a) => a.state === 'done').length > 1 && (
              <div className="glance">
                <button aria-pressed={!filtered} onClick={() => select(undefined)}>
                  {t('questions.replies')}
                </button>
                {poll.map((side) => (
                  <button
                    key={side}
                    data-vote={side}
                    aria-pressed={filtered === side}
                    onClick={() => {
                      select(filtered === side ? undefined : { round: last.id, side })
                      showDetails(false)
                    }}
                  >
                    {t(`questions.${side}`)} {sides[side].length}
                  </button>
                ))}
              </div>
            )}
            {!props.setup &&
              !props.work &&
              !active &&
              last.answers.some((a) => a.state === 'done') && (
                <NextRound
                  {...{ props, root, actions }}
                  round={last}
                  summarized={rounds
                    .slice(rounds.indexOf(last) + 1)
                    .some((r) => r.mode === 'summary' && r.answers.some((a) => a.state === 'done'))}
                />
              )}
            <button
              className="btn small ghost danger"
              disabled={active || actions.busy}
              onClick={() => {
                showDetails(false)
                remove(true)
              }}
            >
              <Trash2 />
              {t('questions.delete')}
            </button>
          </div>
        </div>
      </div>
      <div
        className="scroll questionScroll"
        onScroll={(e) => {
          const el = e.currentTarget
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36
        }}
      >
        <div className="thread">
          <div
            className="replies"
            role="log"
            aria-label={t('questions.conversation')}
            aria-relevant="additions"
          >
            {lines.map(({ key, at, round, answer, showContext }, index) => {
              const closed = folded.has(round.id)
              if (
                answer &&
                (closed ||
                  (filtered &&
                    round === last &&
                    answer.state === 'done' &&
                    vote(answer) !== filtered))
              )
                return null
              const date = dayOf(at)
              const firstOfDay = !index || dayOf(lines[index - 1].at) !== date
              const running = round.answers.some(pending)
              const done = round.answers.filter((a) => a.state === 'done').length
              const passed = round.answers.filter((a) => a.state === 'quiet').length
              const total = round.answers.filter(
                (a) => a.state !== 'skipped' && a.state !== 'continued',
              ).length
              const label = t(closed ? 'questions.expand' : 'questions.collapse')
              const Heading = round === root ? 'h1' : 'h2'
              const recipient =
                round.answers.length === 1 && group ? round.answers[0].name : undefined
              return (
                <Fragment key={key}>
                  {firstOfDay && (
                    <div className="chatDate">
                      <span>{date === today ? t('activity.today') : fmt.moment(at)}</span>
                    </div>
                  )}
                  {answer ? (
                    <Reply
                      member={people.get(answer.member)}
                      {...{ props, round, answer, showContext }}
                    />
                  ) : (
                    <section className="round">
                      {round.mode === 'ask' || round.mode === 'describe' ? (
                        <Heading>
                          <UserText text={round.text} members={props.book.members} />
                          {round.files?.map((file) => (
                            <span className="chatFile" key={file} title={round.files?.join('\n')}>
                              <Paperclip />
                              {file.split('/').at(-1)}
                            </span>
                          ))}
                          {props.work?.note(round)}
                        </Heading>
                      ) : (
                        <span className="chatEvent">
                          {t(
                            round.mode === 'summary' ? 'questions.summary' : 'questions.discussion',
                          )}
                        </span>
                      )}
                      <div className="roundTop">
                        {done > 0 && (
                          <button
                            className="iconBtn small foldMessages"
                            aria-label={label}
                            aria-expanded={!closed}
                            data-tip={label}
                            onClick={() => {
                              const next = new Set(folded)
                              if (!next.delete(round.id)) next.add(round.id)
                              fold(next)
                            }}
                          >
                            <ChevronDown />
                          </button>
                        )}
                        {closed && <span>{t('questions.replyCount', { count: done })}</span>}
                        {recipient &&
                          !round.text.toLowerCase().includes('@' + recipient.toLowerCase()) && (
                            <span>@{recipient}</span>
                          )}
                        <time title={fmt.time(at)}>{fmt.clock(at)}</time>
                        {running && !props.setup && (
                          <StopReply busy={actions.busy} stop={() => void actions.stop(round.id)} />
                        )}
                        {!running && total > 0 && done + passed === total && (
                          <span
                            className="readChat"
                            title={
                              t('questions.progress', { done, total }) +
                              (passed ? ' · ' + t('questions.pass', { count: passed }) : '')
                            }
                          >
                            <CheckCheck />
                          </span>
                        )}
                      </div>
                      {filtered && round === last && (
                        <button className="link" onClick={() => select(undefined)}>
                          {t('questions.replies')}
                        </button>
                      )}
                      {!running && passed === total && passed > 0 && (
                        <p className="allQuiet">{t('questions.silent')}</p>
                      )}
                    </section>
                  )}
                </Fragment>
              )
            })}
          </div>
          <Typing {...{ props, people }} active={working} />
          <div ref={latest} aria-hidden="true" />
          {removing && (
            <Confirm
              title={t('questions.delete')}
              action={t('questions.delete')}
              forGood
              run={async () => {
                for (const chat of roots) if (!(await actions.forget(chat))) return false
                return true
              }}
              problem={t('questions.failedSave')}
              close={() => remove(false)}
            >
              <p>{t('questions.confirm')}</p>
            </Confirm>
          )}
        </div>
      </div>
      {selectedSession && (
        <ChatSession
          key={selectedSession}
          id={selectedSession}
          ctx={props.ctx}
          openInSessions={
            props.setup
              ? undefined
              : () => {
                  transferred.current = true
                  props.ctx.openTerminal(selectedSession)
                }
          }
          close={details ? () => showDetails(false) : closeSession}
        />
      )}
      {below && (
        <button
          className="btn small jumpLatest"
          aria-label={t('questions.latest')}
          onClick={() => latest.current?.scrollIntoView({ block: 'end' })}
        >
          <ArrowDown />
          <span>{t('questions.latest')}</span>
        </button>
      )}
    </div>
  )
}

function UserText({ text, members }: { text: string; members: TeamMember[] }) {
  const parts = mentionRanges(text, members)
  let from = 0
  const spans = parts.map(({ start, end }) => {
    const prefix = text.slice(from, start)
    from = end
    return (
      <Fragment key={start}>
        {prefix}
        <strong>{text.slice(start, end)}</strong>
      </Fragment>
    )
  })
  return (
    <>
      {spans}
      {text.slice(from)}
    </>
  )
}
function NextRound({
  props,
  root,
  round,
  actions,
  summarized,
}: {
  props: QuestionProps
  root: TeamQuestion
  round: TeamQuestion
  actions: ReturnType<typeof useQuestionActions>
  summarized: boolean
}) {
  const { t } = useI18n()
  const { ctx, book } = props
  const ids = round.answers.filter((a) => a.state === 'done').map((a) => a.member)
  const group = plan(ctx.a, book.members, ids)
  const lead = group.selected.find((m) => !group.skipped.includes(m))
  if (props.checking) return <small>{t('team.load')}</small>
  const canDiscuss = round.mode !== 'discuss' && group.selected.length > 1
  return (
    <div className="nextRound">
      {lead &&
        !summarized &&
        (ids.length > 1 || round.answers.some((a) => (a.text?.length ?? 0) > 800)) && (
          <button
            className="btn small"
            disabled={actions.busy}
            title={lead.name}
            onClick={() =>
              void actions.ask('summary', round.text, plan(ctx.a, [lead]), root.id, round.files)
            }
          >
            <TextAlignStart />
            {t('questions.sum')} <em>{t('questions.cost', { count: 1 })}</em>
          </button>
        )}
      {canDiscuss && (
        <button
          className="btn small"
          disabled={actions.busy || !group.count}
          onClick={() => void actions.ask('discuss', round.text, group, root.id, round.files)}
        >
          <MessagesSquare />
          {t('questions.discuss')} <em>{t('questions.cost', { count: group.count })}</em>
        </button>
      )}
      {(canDiscuss || !lead) && <Skipped members={group.skipped} ctx={ctx} />}
    </div>
  )
}
