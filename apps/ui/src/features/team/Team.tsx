import { useCallback, useState, useMemo, useRef, useEffect, type CSSProperties } from 'react'
import type { TeamMember, TeamBook, View } from '@fledgent/contracts'
import { UsersRound, MessagesSquare, ListChecks, UserRoundPlus, Plus, Search } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { teamRequest, demo } from '../../services/api'
import { useI18n } from '../../i18n/I18nProvider'
import { useSteady } from '../../lib/useSteady'
import { folderProblem } from '../tasks/location'
import { useTeamTasks } from '../tasks/team'
import { StartAgent } from '../terminals/StartAgent'
import { useTeam, saveTeam, refreshTeam, teamOf } from './store'
import { useApprovals } from './approvals'
import { clients } from '@fledgent/contracts'
import { Card } from './Card'
import { works, type OpenSession } from './sessions'
import { openMemberSession, useSessions } from './useSessions'
import { MemberPanel } from './MemberPanel'
import { Questions, Composer } from './Questions'
import { First, Add, type AddTab } from './Add'
import { DraftChat } from './DraftChat'
import { Assign, Give } from './Assign'
import { Wardrobe } from './Wardrobe'
import { copyProfile, dropped } from './kitItem'
import { useAskedMember } from './open'
import { available, randomLook } from './model'

export type Tasks = ReturnType<typeof useTeamTasks>
/** What is new, or how it follows from the member as it is by then. Two edits often arrive together. */
export type Edit = Partial<TeamMember> | ((m: TeamMember) => Partial<TeamMember>)
/** The last change to a member, for as long as nothing else has changed. */
export type Saved = { later: boolean; undo?: () => void }
type Notice = { text: string; undo?: () => void; bad?: boolean }
export type Dialog =
  | { kind: 'add'; tab: AddTab }
  | { kind: 'deal' }
  | { kind: 'dress' | 'give' | 'run'; id: string }
/** `id` is the session that says it. Without one it is a question or a request for a permission. */
export type Status = {
  state: 'free' | 'waiting' | 'working'
  title?: string
  id?: string
}
export const stage = (m: TeamMember, i = 0) =>
  ({
    '--dye': m.look.main ?? '#4b78d8',
    '--late': -0.7 * i + 's',
  }) as CSSProperties
// Keep a reader's place when they switch to a member's live terminal for an approval.
const openChats = new Map<string, string>()
const openSetups = new Map<string, string>()
const idle: Status = { state: 'free' }

export function Team({ ctx }: { ctx: Ctx }) {
  const { a } = ctx,
    { t } = useI18n(),
    book = useTeam(a.id, true),
    tasks = useTeamTasks(a.id)
  const { members, questions } = book
  const asked = useAskedMember(a.id)
  const [selected, select] = useState(asked),
    [history, setHistory] = useState(() => !!ctx.tab || (!asked && openChats.has(a.id))),
    [question, choose] = useState<string | undefined>(() => ctx.tab || openChats.get(a.id))
  useEffect(() => {
    if (history && question) openChats.set(a.id, question)
    else openChats.delete(a.id)
  }, [a.id, history, question])
  const [dialog, show] = useState<Dialog>(),
    [search, filter] = useState('')
  // Keep the audience with its draft. Use the original group when reopening a chat, even after a directed turn.
  const [audiences, setAudiences] = useState<Record<string, string[] | undefined>>({})
  const thread = history ? question : undefined
  const who = useMemo(() => {
    if (!thread || Object.hasOwn(audiences, thread)) return audiences[thread ?? '']
    const root = questions.find((q) => q.id === thread)
    return root?.answers.map((a) => a.member)
  }, [audiences, questions, thread])
  const setWho = (ids?: string[]) => setAudiences((all) => ({ ...all, [thread ?? '']: ids }))
  const [notice, notify] = useState<Notice>(),
    [saving, setSaving] = useState(false)
  const [last, remember] = useState<{
    was: TeamMember
    final: boolean
    revision: number
  }>()
  const active = members.find((x) => x.id === selected)
  const editing = dialog && 'id' in dialog ? members.find((x) => x.id === dialog.id) : undefined
  // Keep compact cards mounted. Clearing a filter should not rebuild every avatar.
  const query = members.length > 12 && search.trim().toLowerCase()
  const matching = query
    ? new Set(members.filter((m) => (m.name + ' ' + m.title).toLowerCase().includes(query)))
    : undefined
  const close = () => show(undefined)
  const write = useRef(Promise.resolve())
  // Apply edits in order. A last keystroke and a click on another control often arrive together.
  function save(action: (list: TeamMember[]) => TeamMember[], done?: () => void) {
    let success = false
    setSaving(true)
    const next = write.current
      .then(async () => {
        const updated = action(teamOf(a.id).members)
        await saveTeam(a.id, updated)
        success = true
        done?.()
      })
      .catch((e: unknown) => {
        notify({ bad: true, text: String(e) })
        void refreshTeam(a.id, true)
      })
    write.current = next
    return next.then(() => {
      if (write.current === next) setSaving(false)
      return success
    })
  }
  /** Tasks follow the name. The member that it was before comes back with Undo. */
  function replace(id: string, next: (m: TeamMember) => TeamMember, undoing = false, expected?: number) {
    let was: TeamMember | undefined
    return save(
      (list) => {
        if (
          expected !== undefined &&
          (expected !== teamOf(a.id).revision || !list.some((m) => m.id === id))
        )
          throw new Error(t('errors.dataChanged'))
        return list.map((m) => (m.id === id ? next((was = m)) : m))
      },
      () => {
        const { members, revision } = teamOf(a.id)
        const now = members.find((m) => m.id === id)
        if (!was || !now) return
        if (was.name !== now.name && tasks.ready) tasks.rename(was.name, now.name)
        remember(undoing ? undefined : { was, final: !!dropped(was, now).length, revision })
      },
    )
  }
  const change = (id: string, edit: Edit) =>
    replace(id, (m) => ({
      ...m,
      ...(typeof edit === 'function' ? edit(m) : edit),
    }))
  function savedOf(m: TeamMember): Saved | undefined {
    // While the next one is on its way, this is still the last one.
    if (last?.was.id !== m.id || (last.revision !== book.revision && !saving)) return
    const { was, final } = last
    const told = (x: TeamMember) => JSON.stringify([x.prompt, x.always])
    return {
      later: told(was) !== told(m),
      undo: final ? undefined : () => void replace(m.id, () => was, true),
    }
  }
  const append = (rows: TeamMember[]) => save((list) => [...list, ...rows])
  function added(rows: TeamMember[], one = true) {
    close()
    setHistory(false)
    filter('')
    select(one ? rows[0].id : undefined)
    notify(undefined)
    ctx.flash({
      id: a.id,
      say: (t) => (rows.length === 1 ? t('team.joined', { name: rows[0].name }) : t('team.copied')),
      undo: () =>
        void save(
          (list) => list.filter((m) => !rows.some((r) => r.id === m.id)),
          () => select(undefined),
        ),
    })
  }
  async function add(rows: TeamMember[], one = true) {
    if (rows.length && (await append(rows))) added(rows, one)
  }
  function remove(m: TeamMember) {
    const index = members.indexOf(m)
    void save(
      (list) => list.filter((x) => x.id !== m.id),
      () => {
        const restore = tasks.off ? () => {} : tasks.rename(m.name)
        select(undefined)
        setWho(undefined)
        notify({
          text: t('team.removed'),
          undo: () => void save((list) => list.toSpliced(index, 0, m), restore),
        })
      },
    )
  }
  const ask = useCallback((id: string) => {
    select(undefined)
    setHistory(false)
    setAudiences((all) => ({ ...all, '': [id] }))
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('.teamWork .ask textarea')?.focus(),
    )
  }, [])
  const openQuestion = (id?: string) => {
    choose(id)
    setHistory(true)
    select(undefined)
  }
  useEffect(() => {
    if (!notice || notice.bad) return
    const id = setTimeout(() => notify(undefined), 7500)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    if (!selected || dialog) return
    const clear = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open],.popAt')) select(undefined)
    }
    document.addEventListener('keydown', clear)
    return () => document.removeEventListener('keydown', clear)
  }, [selected, dialog])
  const approvals = useApprovals(
    ctx.terminals.list.some((x) => x.member && x.agent === a.id && !x.ended && !x.run),
  )
  const sessions = useSessions(ctx, members.length > 0)
  const activity = useMemo(() => {
    const all = new Map<string, Status>()
    for (const [
      member,
      {
        list: [first],
      },
    ] of Object.entries(sessions.of))
      if (first && (works(first) || first.mood === 'waiting'))
        all.set(member, {
          state: works(first) ? 'working' : 'waiting',
          title: first.title,
          id: first.id,
        })
    if (book.active)
      for (const q of questions)
        for (const ans of q.answers) {
          if (ans.state === 'working' && !all.has(ans.member))
            all.set(ans.member, { state: 'working', title: q.text })
        }
    for (const request of approvals)
      if (request.agent === a.id) {
        all.set(request.member, {
          state: 'waiting',
          title: request.server + ' / ' + request.tool,
        })
      }
    return all
  }, [approvals, sessions.of, a.id, book.active, questions])
  // The cards are only drawn again when something about their member is new.
  const now = useRef(ctx)
  now.current = ctx
  const openOne = useCallback<OpenSession>((...which) => openMemberSession(now.current, ...which), [])
  const free = tasks.ready ? tasks.open.filter((t) => !t.owners.length) : []
  const [designer, design] = useState(() => (asked || ctx.tab ? undefined : openSetups.get(a.id)))
  const [starter, prefill] = useState<string | { member: string; returnTo?: string }>('')
  const quick = typeof starter === 'string' ? undefined : members.find((m) => m.id === starter.member)
  const initialPrompt = typeof starter === 'string' ? starter : quick && '@' + quick.name + ' '
  function setup(id = '', prompt: typeof starter = '') {
    close()
    prefill(prompt)
    select(undefined)
    openSetups.set(a.id, id)
    design(id)
  }
  const { updateWithAI } = useSteady({
    updateWithAI: (member: string) => setup(undefined, { member, returnTo: selected }),
  })
  function leaveSetup() {
    openSetups.delete(a.id)
    design(undefined)
    if (typeof starter !== 'string') select(starter.returnTo)
    prefill('')
  }
  // A notification can arrive while another conversation in this project is open.
  useEffect(() => {
    if (!ctx.tab) return
    close()
    leaveSetup()
    openQuestion(ctx.tab)
    ctx.go('team')
  }, [ctx.tab])
  const start = (tab: AddTab = 'roles') => show({ kind: 'add', tab })
  const [verified, verify] = useState<View['available']>()
  useEffect(() => {
    if (demo) return
    let gone = false
    const check = () => {
      void teamRequest<{ available: NonNullable<View['available']> }>({
        op: 'teamCapabilities',
        id: a.id,
      })
        .then(({ available }) => {
          if (!gone) verify(available)
        })
        .catch(() => {
          if (!gone)
            verify(Object.fromEntries(clients.map((c) => [c, false])) as NonNullable<View['available']>)
        })
    }
    check()
    window.addEventListener('focus', check)
    return () => {
      gone = true
      window.removeEventListener('focus', check)
    }
  }, [a.id])
  const mention = useRef<(m: TeamMember) => void>(() => {})
  // Every list of clients on this page knows the same.
  const here = useMemo(
    () => (verified ? { ...ctx, a: { ...ctx.a, available: verified } } : ctx),
    [ctx, verified],
  )
  const comm = {
    mention,
    checking: !demo && !verified,
    ctx: here,
    book: book as TeamBook,
    tasks,
    question: thread,
    show: openQuestion,
    who,
    setWho,
  }
  const count = questions.filter((q) => !q.parent && !q.work && q.mode !== 'describe').length
  const showFirst = !members.length && !count
  if (!book.loaded)
    return (
      <div className="teamPage">
        <div className="soon">
          {book.error ?? t('team.load')}
          {book.error && (
            <button className="btn" onClick={() => void refreshTeam(a.id, true)}>
              {t('team.retry')}
            </button>
          )}
        </div>
      </div>
    )
  if (designer !== undefined && initialPrompt !== undefined)
    return (
      <DraftChat
        ctx={ctx}
        quick={quick}
        initialPrompt={initialPrompt}
        book={book}
        tasks={tasks}
        question={designer || undefined}
        show={setup}
        close={leaveSetup}
        save={(m, editing) =>
          editing ? replace(editing.member, () => m, false, editing.revision) : append([m])
        }
        finish={(m, updated) => {
          leaveSetup()
          if (!updated) return added([m])
          setHistory(false)
          filter('')
          select(m.id)
          notify(undefined)
          ctx.flash({ id: a.id, say: (t) => t('team.updated', { name: m.name }) })
        }}
      />
    )
  return (
    <section className="teamPage teamMain" aria-label={t('app.page_team')}>
      <div className={'teamBody' + (active ? ' panelOpen' : '')}>
        <div className="teamWork">
          {notice && (
            <div role="status" className={'teamMessage' + (notice.bad ? ' bad' : '')}>
              {notice.text}
              {notice.undo && (
                <button
                  className="link"
                  onClick={() => {
                    notice.undo?.()
                    notify(undefined)
                  }}
                >
                  {t('team.undo')}
                </button>
              )}
              {notice.bad && (
                <button className="link" onClick={() => notify(undefined)}>
                  {t('common.close')}
                </button>
              )}
            </div>
          )}
          {tasks.error && (
            <div className="teamMessage bad">
              {folderProblem(tasks.error, t)}
              <button className="link" onClick={tasks.retry}>
                {t('team.retry')}
              </button>
            </div>
          )}
          {showFirst ? (
            <First ctx={ctx} start={start} setup={setup} add={add} />
          ) : (
            <div className={history ? 'questionSpace' : 'teamSpace'}>
              <div className="bar">
                <div className="seg">
                  <button
                    aria-pressed={!history}
                    onClick={() => {
                      setHistory(false)
                      choose(undefined)
                    }}
                  >
                    <UsersRound />
                    {t('team.members')}
                  </button>
                  <button aria-pressed={history} onClick={() => openQuestion()}>
                    <MessagesSquare />
                    {t('team.questions')}
                    {count > 0 && <em>{count}</em>}
                  </button>
                </div>
                {!history && <div className="grow" />}
                {members.length > 12 && !history && (
                  <label className="field">
                    <Search />
                    <input
                      type="search"
                      placeholder={t('team.find')}
                      aria-label={t('team.find')}
                      value={search}
                      onChange={(e) => filter(e.target.value)}
                    />
                  </label>
                )}
                {!history && !!free.length && members.length > 0 && (
                  <button className="btn" onClick={() => show({ kind: 'deal' })}>
                    <ListChecks />
                    {free.length === 1 ? t('team.assignOne') : t('team.assign', { n: free.length })}
                  </button>
                )}
                {(!history || !members.length) && (
                  <button className="btn primary" onClick={() => start()}>
                    <UserRoundPlus />
                    {t('team.add')}
                  </button>
                )}
              </div>
              {history ? (
                <Questions {...comm} />
              ) : (
                <div className="scroll">
                  <div className={'members' + (members.length > 12 ? ' many' : '')}>
                    {members.map((m, i) => (
                      <Card
                        key={m.id}
                        m={m}
                        project={a}
                        i={i}
                        many={members.length > 12}
                        open={m === active}
                        hidden={matching ? !matching.has(m) : false}
                        select={select}
                        ask={ask}
                        updateWithAI={saving ? undefined : updateWithAI}
                        show={show}
                        status={activity.get(m.id) ?? idle}
                        sessions={sessions.of[m.id]}
                        openSession={openOne}
                        canGive={tasks.ready}
                      />
                    ))}
                    {!(matching?.size ?? members.length) && (
                      <p>{t(matching ? 'team.emptyResult' : 'team.noTeam')}</p>
                    )}
                    <button className="adding" onClick={() => start()}>
                      <Plus />
                      {t('team.add')}
                    </button>
                  </div>
                </div>
              )}
              {members.length > 0 && (
                <Composer {...comm} hints={history ? !question : count < 2 && !active} />
              )}
            </div>
          )}
        </div>
        {active && (
          <MemberPanel
            key={active.id}
            ctx={here}
            tasks={tasks}
            book={book}
            member={active}
            status={activity.get(active.id) ?? idle}
            sessions={sessions.of[active.id]}
            unread={
              sessions.problem && {
                problem: sessions.problem,
                again: sessions.read,
              }
            }
            openSession={openOne}
            change={(edit) => change(active.id, edit)}
            saving={saving}
            saved={savedOf(active)}
            close={() => select(undefined)}
            updateWithAI={() => updateWithAI(active.id)}
            ask={() => ask(active.id)}
            remove={() => remove(active)}
            copy={() =>
              add([
                {
                  ...copyProfile(active),
                  id: 'm-' + crypto.randomUUID(),
                  name: available(active.name, members),
                  look: randomLook(a, members),
                },
              ])
            }
            run={() => show({ kind: 'run', id: active.id })}
            give={() => show({ kind: 'give', id: active.id })}
            dress={() => show({ kind: 'dress', id: active.id })}
          />
        )}
      </div>
      {dialog?.kind === 'add' && (
        <Add
          ctx={here}
          tab={dialog.tab}
          book={book}
          close={close}
          add={add}
          setup={setup}
          saving={saving}
        />
      )}
      {dialog?.kind === 'deal' && (
        <Assign tasks={tasks} list={free} members={members} close={close} notify={notify} />
      )}
      {dialog?.kind === 'give' && editing && (
        <Give member={editing} tasks={tasks} close={close} notify={notify} />
      )}
      {dialog?.kind === 'dress' && editing && (
        <Wardrobe
          member={editing}
          members={members}
          project={a}
          close={close}
          apply={(look) => {
            void change(editing.id, { look })
            close()
          }}
        />
      )}
      {dialog?.kind === 'run' && editing && (
        <StartAgent ctx={ctx} from={{ id: a.id, member: editing.id }} close={close} submit={ctx.submit}>
          {null}
        </StartAgent>
      )}
    </section>
  )
}
