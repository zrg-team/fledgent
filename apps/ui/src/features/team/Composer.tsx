import type {
  Client,
  TeamAnswer,
  TeamAsk,
  TeamBook,
  TeamDraft,
  TeamMember,
  TeamQuestion,
  WorkContext,
  WorkKind,
} from '@fledgent/contracts'
import { ArrowUp, Check, ChevronDown, Square, UsersRound } from 'lucide-react'
import {
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Ctx } from '../../app/context'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import { names } from '../../lib/clients'
import { mac } from '../../lib/keys'
import { demo } from '../../services/api'
import type { useTeamTasks } from '../tasks/team'
import { moodOf } from '../terminals/model'
import { AddFiles, ChosenFiles } from './Evidence'
import { MemberIcon } from './MemberIcon'
import { editContext } from './draft'
import { addressed, filesOf, pending, plan, type Plan } from './questionModel'
import { useMentions } from './useMentions'
import { leaveChat, questionRequest, sendChat } from './store'

const enter = 'Enter'

/** Who gets the next message about a work, and which chat goes on with it. */
export type Aim = {
  name: string
  member?: TeamMember
  client: Client
  /** The first message of that chat. Without one a new chat begins. */
  parent?: string
  /** What Send does with its session, in words. */
  going: string
  /** Why nobody can answer. */
  away?: string
}
/**
 * The chat stands beside a work: one picture, video or text. Each message goes to one agent, with the
 * version and the place that are on the screen.
 */
export type WorkTalk = {
  /** All messages about this work, whoever got them. */
  rounds: TeamQuestion[]
  kind: WorkKind
  context: WorkContext
  draft: { text: string; files?: string[] }
  write: (draft: { text: string; files?: string[] }) => void
  /** `member` is somebody who is mentioned in the text. */
  aim: (member?: string) => Aim
  recipient: (aim: Aim, mentioned: boolean) => ReactNode
  /** What the next message is about, and what one of them was about. */
  about: ReactNode
  note: (round: TeamQuestion) => ReactNode
  /** What came of an answer. */
  result: (round: TeamQuestion, answer: TeamAnswer) => ReactNode
  /** The message is on its way. Gives the way back, in case it does not arrive. */
  sent: (aim: Aim) => () => void
}

export type QuestionProps = {
  ctx: Ctx
  work?: WorkTalk
  checking?: boolean
  setup?: {
    context: TeamDraft
    needsMember: boolean
    running?: string
    locked: boolean
    example: React.RefObject<() => void>
    initialPrompt: string
  }
  mention?: React.RefObject<(m: TeamMember) => void>
  book: TeamBook
  tasks: ReturnType<typeof useTeamTasks>
  question?: string
  show: (id?: string) => void
  who?: string[]
  setWho: (ids?: string[]) => void
}

export function Crowd({
  project,
  members,
  limit = 6,
}: {
  project: Ctx['a']
  members: TeamMember[]
  limit?: number
}) {
  return (
    <span className="crowd" title={members.map((m) => m.name).join(', ')}>
      {members.slice(0, limit).map((m) => (
        <MemberIcon key={m.id} member={m} project={project} size={26} />
      ))}
      {members.length > limit && <em>+{members.length - limit}</em>}
    </span>
  )
}

/** Only the selected members receive this turn. */
export function useQuestionActions({
  ctx,
  show,
  setup,
  question,
  book,
  who,
  setWho,
}: QuestionProps) {
  const { locale } = useI18n()
  const [busy, wait] = useState(false)
  const lock = useRef(false)
  const id = ctx.a.id
  const visit = useRef(0)
  const viewing = useRef(question)
  useLayoutEffect(() => {
    viewing.current = question
    return () => {
      viewing.current = undefined
      visit.current++
    }
  }, [id, question])
  async function run(request: Extract<TeamAsk, { op: 'teamAsk' | 'teamStop' | 'teamForget' }>) {
    if (lock.current) return false
    lock.current = true
    wait(true)
    try {
      await questionRequest(request, ctx.a.client)
      void ctx.terminals.refresh()
      return true
    } catch (error) {
      ctx.fail(error)
      return false
    } finally {
      lock.current = false
      wait(false)
    }
  }
  async function ask(
    mode: 'ask' | 'summary' | 'discuss',
    text: string,
    to: Plan,
    parent?: string,
    files?: string[],
    target?: TeamMember,
    about?: { work: WorkContext; client: Client; kind: WorkKind },
  ) {
    if ((!setup && !about && !to.count) || !text.trim()) return false
    const key = 'q-' + crypto.randomUUID()
    const at = visit.current
    const draft = target ? editContext(ctx.a, target, book.revision) : setup?.context
    const request: Extract<TeamAsk, { op: 'teamAsk' }> = {
      op: 'teamAsk',
      id,
      key,
      text: text.trim(),
      mode: setup ? 'describe' : mode,
      ...(setup && { draft }),
      locale,
      parent,
      members: setup ? [] : to.selected.map((m) => m.id),
      ...(to.skipped.length && { skipped: to.skipped.map((m) => m.id) }),
      ...(files?.length && { files }),
      ...(about && { work: about.work, client: about.client }),
    }
    if (!setup && mode === 'ask') {
      const sent = sendChat(request, ctx.a.client, about?.kind)
      // The first message owns the thread from this keystroke onward, even
      // when the app is still starting its terminals.
      if (!parent) show(key)
      try {
        await sent
        return true
      } catch (error) {
        if (!parent && viewing.current === key) {
          // Keep a rejected direct message addressed to its original recipient.
          setWho(who)
          show()
        }
        ctx.fail(error)
        return false
      }
    }
    const ok = await run(request)
    if (ok && at === visit.current) show(parent ?? key)
    else if (ok) leaveChat(ctx, parent ?? key, key)
    return ok
  }
  return {
    busy,
    ask,
    stop: (key: string) => run({ op: 'teamStop', id, key }),
    async forget(key: string) {
      const ok = await run({ op: 'teamForget', id, key })
      if (ok) show()
      return ok
    },
  }
}

function Recipients({ props, to, name }: { props: QuestionProps; to: Plan; name: string }) {
  const { ctx, book, setWho } = props
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, toggle] = useState(false)
  const [filter, search] = useState('')
  const selected = new Set(to.selected.map((m) => m.id))
  function free() {
    const busy = new Set(
      ctx.terminals.list
        .filter((x) => x.agent === ctx.a.id && !x.ended && moodOf(x) !== 'idle')
        .map((x) => x.member),
    )
    for (const q of book.questions) for (const a of q.answers) if (pending(a)) busy.add(a.member)
    setWho(book.members.filter((m) => !busy.has(m.id)).map((m) => m.id))
  }
  function change(id: string) {
    if (!selected.delete(id)) selected.add(id)
    setWho(selected.size === book.members.length ? undefined : [...selected])
  }
  return (
    <>
      <button
        type="button"
        className="whom"
        ref={at}
        aria-expanded={open}
        aria-haspopup="menu"
        title={t('questions.who')}
        onClick={() => {
          search('')
          toggle(!open)
        }}
      >
        {to.selected.length === book.members.length && book.members.length > 1 ? (
          <UsersRound />
        ) : (
          <Crowd project={ctx.a} members={to.selected} limit={3} />
        )}
        <span className="cut">{name}</span>
        <ChevronDown />
      </button>
      {open && (
        <Popover
          at={at}
          name="teamPage"
          label={t('questions.who')}
          role="menu"
          close={() => toggle(false)}
        >
          <div id="pop" className="people">
            <div className="fast">
              <button type="button" role="menuitem" onClick={() => setWho()}>
                {t('questions.everyone')}
              </button>
              <button type="button" role="menuitem" onClick={free}>
                {t('questions.free')}
              </button>
              <button type="button" role="menuitem" onClick={() => setWho([])}>
                {t('questions.nobody')}
              </button>
            </div>
            {book.members.length > 8 && (
              <input
                type="search"
                aria-label={t('questions.search')}
                placeholder={t('questions.search')}
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <div className="pickList">
              {book.members
                .filter(
                  (m) =>
                    !filter ||
                    (m.name + ' ' + m.title).toLowerCase().includes(filter.toLowerCase()),
                )
                .map((m) => (
                  <button
                    type="button"
                    className="who"
                    key={m.id}
                    role="menuitemcheckbox"
                    aria-checked={selected.has(m.id)}
                    onClick={() => change(m.id)}
                  >
                    <i className="tickBox">
                      <Check />
                    </i>
                    <MemberIcon project={ctx.a} member={m} size={28} />
                    <span className="cut">{m.name}</span>
                    <small className="cut">{m.title}</small>
                  </button>
                ))}
            </div>
          </div>
        </Popover>
      )}
    </>
  )
}

export function Skipped({ members, ctx }: { members: TeamMember[]; ctx: Ctx }) {
  const { t } = useI18n()
  if (!members.length) return null
  return (
    <div role="status">
      <b>{t('questions.skipped', { count: members.length })}</b> · {t('questions.unavailable')}
      <div>
        {members.map((m) => m.name + ' (' + names[m.client ?? ctx.a.client] + ')').join(', ')}
      </div>
    </div>
  )
}

export function StopReply({ busy, stop }: { busy: boolean; stop: () => void }) {
  const { t } = useI18n()
  return (
    <button type="button" className="btn stopReply" disabled={busy} onClick={stop}>
      <Square aria-hidden fill="currentColor" />
      {t('questions.stop')}
    </button>
  )
}

export function Composer({ hints, ...props }: QuestionProps & { hints: boolean }) {
  const { ctx, book, who, setWho, question, setup, work } = props
  const { t } = useI18n()
  const [drafts, setDrafts] = useState<Record<string, { text: string; files?: string[] }>>(() => ({
    '': { text: setup?.initialPrompt ?? '' },
  }))
  const key = question ?? ''
  // What is written about a work has to outlive this page, so the page with the work keeps it.
  const { text = '', files: picked } = work?.draft ?? drafts[key] ?? {}
  const write = (text: string, files = picked) =>
    work ? work.write({ text, files }) : setDrafts((all) => ({ ...all, [key]: { text, files } }))
  const field = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(setup?.example, () => () => {
    write(t('team.draftExample'))
    field.current?.focus()
  })
  useLayoutEffect(() => {
    const el = field.current
    if (!setup || !el) return
    el.focus({ preventScroll: true })
    if (!question && setup.context.editing) el.setSelectionRange(el.value.length, el.value.length)
  }, [question])
  useLayoutEffect(() => {
    const el = field.current
    if (!el || CSS.supports('field-sizing', 'content')) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [text])
  const { ask, busy, stop } = useQuestionActions(props)
  const running = setup?.running
  const picker = useMentions(props, field, text, write)
  const { targets, unknown: unresolved } = useMemo(
    () => addressed(text, book.members),
    [text, book.members],
  )
  // In setup a mention selects a profile. Only the project client gets the request.
  const target = setup && book.members.find((m) => m.id === targets[0])
  const fresh =
    !!setup && (setup.needsMember || (!!target && target.id !== setup.context.editing?.member))
  const editing =
    target ??
    (setup &&
      !setup.needsMember &&
      book.members.find((m) => m.id === setup.context.editing?.member))
  const aim = work?.aim(targets[0])
  const only = aim?.member
  const to = useMemo(
    () =>
      work
        ? { selected: only ? [only] : [], skipped: [], count: 1 }
        : plan(ctx.a, setup ? [] : book.members, targets.length ? targets : who),
    [ctx.a, book.members, who, targets, !!setup, !!work, only],
  )
  const count = to.selected.length
  const name = aim
    ? aim.name
    : count === book.members.length && count > 1
      ? t('questions.everyone')
      : count === 1
        ? to.selected[0].name
        : !count
          ? t('questions.nobody')
          : t('questions.members', { count })
  // A directed file stays with its original recipients.
  const parent = useMemo(
    () => question && book.questions.find((q) => q.id === question),
    [book.questions, question],
  )
  const client = (parent && !fresh && parent.answers[0]?.client) || ctx.a.client
  const prior = useMemo(
    () =>
      work
        ? []
        : setup
          ? fresh
            ? []
            : (book.questions.find((q) => question && (q.parent ?? q.id) === question)?.files ?? [])
          : filesOf(
              book.questions,
              question,
              to.selected.filter((m) => !to.skipped.includes(m)),
            ),
    [book.questions, question, to, setup, fresh, !!work],
  )
  const files = picked ?? prior
  const chosen = { files, busy, set: (files: string[]) => write(text, files) }
  // Don't silently broadcast a message addressed to an unknown person.
  const unknown = unresolved && (!!setup || !!work || !targets.length)
  const multiple = work
    ? targets.length > 1
    : setup && (targets.length > 1 || (!question && setup.context.editing && fresh))
  const disabled =
    props.checking ||
    !text.trim() ||
    ((target ?? (work && only))
      ? text.trim().toLowerCase() === '@' + (target ?? only)!.name.toLowerCase()
      : false) ||
    (setup ? setup.locked : !to.count) ||
    !!aim?.away ||
    busy ||
    unknown ||
    multiple ||
    (setup?.needsMember && !target) ||
    !!picker.menu
  return (
    <div className="askDock" data-foot>
      {hints && (
        <div className="hints">
          {[t('questions.hintShip'), t('questions.hintFix'), t('questions.hintRemove')].map(
            (hint) => (
              <button
                type="button"
                key={hint}
                className="btn small"
                onClick={() => {
                  write(hint)
                  field.current?.focus()
                }}
              >
                {hint}
              </button>
            ),
          )}
        </div>
      )}
      <form
        className="ask"
        onSubmit={async (e) => {
          e.preventDefault()
          if (disabled) return
          if (work && aim) {
            const undo = work.sent(aim)
            const about = { work: work.context, client: aim.client, kind: work.kind }
            const sent = ask('ask', text, to, aim.parent, files, undefined, about)
            work.write({ text: '' })
            field.current?.focus({ preventScroll: true })
            if (!(await sent)) undo()
            return
          }
          const thread = parent && !fresh ? (parent.parent ?? parent.id) : undefined
          const sent = ask('ask', text, to, thread, files, fresh ? target : undefined)
          if (setup && !(await sent)) return
          if (!parent) setWho()
          setDrafts((all) => {
            const next = { ...all }
            delete next[key]
            return next
          })
          field.current?.focus({ preventScroll: true })
          if (!setup && !(await sent)) {
            // Preserve the next draft if the app rejects an earlier message.
            setDrafts((all) =>
              all[key]?.text || all[key]?.files
                ? all
                : {
                    ...all,
                    [key]: { text, files },
                  },
            )
          }
        }}
      >
        {picker.menu}
        {work?.about}
        <textarea
          {...picker.input}
          ref={field}
          name="text"
          rows={1}
          maxLength={4000}
          enterKeyHint={running ? undefined : 'send'}
          aria-label={t('questions.yourQuestion')}
          aria-description={running ? undefined : t('questions.keys')}
          placeholder={
            setup
              ? t(
                  setup.needsMember
                    ? 'team.mentionEdit'
                    : parent || setup.context.editing
                      ? 'team.refine'
                      : book.members.length
                        ? 'team.createOrEdit'
                        : 'team.describe',
                )
              : parent && !work
                ? t('questions.follow')
                : count === book.members.length && !work
                  ? t('questions.placeholder')
                  : t('questions.askName', { name })
          }
          readOnly={!!setup && busy}
          value={text}
          onKeyDown={(e) => {
            // Enter can also confirm a composed character, including on keyboards reporting 229.
            if (e.nativeEvent.isComposing || e.keyCode === 229 || picker.keydown(e)) return
            if (e.key !== enter || e.shiftKey) return
            e.preventDefault()
            if (!disabled && !e.repeat) e.currentTarget.form?.requestSubmit()
          }}
          onChange={(e) => {
            write(e.currentTarget.value)
            picker.changed(e.currentTarget)
          }}
        />
        <ChosenFiles {...chosen} />
        <div className="askEnd">
          {setup ? (
            <span className="whom addressed">
              <AgentAvatar id={ctx.a.id} />
              <span className="cut">{names[client]}</span>
            </span>
          ) : work && aim ? (
            work.recipient(aim, !!targets.length)
          ) : targets.length ? (
            <span className="whom addressed" title={t('questions.previous')}>
              <Crowd project={ctx.a} members={to.selected} limit={3} />
              <span className="cut">{count === 1 ? t('questions.only', { name }) : name}</span>
            </span>
          ) : (
            <Recipients props={props} name={name} to={to} />
          )}
          {((!setup && !work) || !!book.members.length) && picker.trigger}
          <AddFiles {...chosen} project={ctx.a.id} />
          <small role="status">
            {props.checking
              ? t('team.load')
              : editing
                ? t('team.editing', { name: editing.name })
                : demo
                  ? t('questions.sample')
                  : aim
                    ? aim.going
                    : setup
                      ? t(setup.needsMember ? 'questions.mention' : 'team.projectSession')
                      : t('questions.plan', { count: to.count })}
          </small>
          {running ? (
            <StopReply
              busy={busy}
              stop={() => {
                void stop(running)
                field.current?.focus({ preventScroll: true })
              }}
            />
          ) : (
            <button
              type="submit"
              className="btn primary"
              disabled={disabled}
              data-tip={t('questions.keys')}
            >
              {t('questions.ask')}
              <ArrowUp />
            </button>
          )}
        </div>
        <div className="askDetail">
          {unknown && !picker.menu && <b>{t('questions.unknown')}</b>}
          {multiple && <b>{t('team.oneMember')}</b>}
          {setup?.needsMember && !target && text.trim() && !picker.menu && !unknown && (
            <b>{t('team.mentionEdit')}</b>
          )}
          {aim?.away && <b>{aim.away}</b>}
          <Skipped ctx={ctx} members={to.skipped} />
          {!setup && !to.count && <b>{t('questions.noOne')} </b>}
        </div>
      </form>
      <div className="askHelp">
        {demo ? (
          t('questions.demo')
        ) : setup ? (
          <span>{t('team.draftCost', { client: names[client] })}</span>
        ) : work ? null : (
          <span title={t('questions.sharing')}>
            {t(to.count > 1 ? 'questions.queue' : 'questions.previous')}
          </span>
        )}
        <span className="askKeys" aria-hidden="true">
          {!running && (
            <>
              <kbd>{enter}</kbd> {t('questions.send')}
            </>
          )}
          <kbd>
            {mac ? '⇧' : 'Shift + '}
            {enter}
          </kbd>{' '}
          {t('memory.newLine')}
        </span>
      </div>
    </div>
  )
}
