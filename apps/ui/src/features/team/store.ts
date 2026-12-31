import { useEffect, useSyncExternalStore } from 'react'
import type { Ctx } from '../../app/context'
import type {
  Client,
  TeamAsk,
  TeamBook,
  TeamMember,
  TeamNote,
  TeamNotes,
  TeamQuestion,
} from '@fledgent/contracts'
import { demo, teamRequest } from '../../services/api'
import { addKitItem } from './kitItem'
import { pending as inProgress } from './questionModel'

type Snapshot = TeamBook & { loaded: boolean; error?: string }
const empty: Snapshot = { members: [], revision: 0, questions: [], loaded: false }
class Team {
  current = empty
  sessionChat?: { key: string; turn: string }
  listeners = new Set<() => void>()
  pending?: Promise<void>
  // Messages already dispatched to the app, but not yet seen in a read.
  sending = new Map<string, Promise<unknown>>()
  private visits = new Map<string, Promise<void>>()
  history = false
  timer?: ReturnType<typeof setTimeout>
  constructor(readonly id: string) {}
  get = () => this.current
  listen = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
      if (!this.listeners.size && !demo) {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => {
          if (!this.listeners.size) teams.delete(this.id)
        }, 60000)
      }
    }
  }
  changed(next: Partial<Snapshot>) {
    this.current = { ...this.current, ...next }
    for (const fn of this.listeners) fn()
  }
  // Keep navigation RPCs in order for this thread only. An enter can supersede
  // a leave still waiting for an optimistic send. Sends never wait here.
  async visit(key: string, action: (current: () => boolean) => Promise<void>) {
    const previous = this.visits.get(key)
    const current = (): boolean => this.visits.get(key) === visit
    const visit = Promise.resolve(previous)
      .catch(() => {}) // The previous caller reports its own error.
      .then(async () => {
        if (current()) await action(current)
      })
    this.visits.set(key, visit)
    try {
      await visit
    } finally {
      if (current()) this.visits.delete(key)
    }
  }
  read(history: boolean, progress = false): Promise<void> {
    if (!this.id) return Promise.resolve()
    if (this.pending)
      return history && !this.history
        ? this.pending.then(() => this.read(true, progress))
        : this.pending
    this.history = history && !progress
    const read = async () => {
      if (demo) {
        this.changed({ loaded: true })
        return
      }
      try {
        const pending = progress
          ? this.current.questions.filter((q) => q.answers.some(inProgress)).map((q) => q.id)
          : undefined
        const delta = pending && pending.length <= 500 ? pending : undefined
        const book = await teamRequest<TeamBook>({
          op: 'teamRead',
          id: this.id,
          history,
          pending: delta,
          revision: this.current.loaded ? this.current.revision : undefined,
        })
        if (history) for (const q of book.questions) this.sending.delete(q.id)
        if (delta) {
          const updated = new Map(book.questions.map((q) => [q.id, q]))
          const previous = this.current.questions.filter(
            (q) => !this.sending.has(q.id) && (!delta.includes(q.id) || updated.has(q.id)),
          )
          const existing = new Set(previous.map((q) => q.id))
          book.questions = [
            ...book.questions.filter((q) => !existing.has(q.id)),
            ...previous.map((q) => updated.get(q.id) ?? q),
          ]
        }
        // No worker survived closing the app. Show interrupted questions without resending.
        if (history && !book.active)
          for (const question of book.questions) {
            if (question.answers.some(inProgress)) {
              question.answers = question.answers.map((a) =>
                inProgress(a) ? { ...a, state: 'stopped' } : a,
              )
            }
          }
        // A poll started before Enter can arrive after several newer messages.
        // Keep the local bubbles until the app returns their exact IDs.
        if (this.sending.size) {
          if (history)
            book.questions = [
              ...this.current.questions.filter((q) => this.sending.has(q.id)),
              ...book.questions,
            ]
          book.active = true
        }
        const stale = book.revision < this.current.revision
        const same = this.current.loaded && this.current.revision === book.revision
        this.changed({
          ...book,
          ...((stale || same) && {
            members: this.current.members,
            revision: this.current.revision,
          }),
          ...(!history && { questions: this.current.questions }),
          loaded: true,
          error: undefined,
        })
      } catch (error) {
        this.changed({ error: String(error) })
      }
    }
    this.pending = read().finally(() => {
      this.pending = undefined
    })
    return this.pending
  }
}
const teams = new Map<string, Team>()
function entry(id = '') {
  let team = teams.get(id)
  if (!team) {
    team = new Team(id)
    teams.set(id, team)
  }
  return team
}
export const teamOf = (id: string) => entry(id).get()
export const refreshTeam = (id: string, history = false) => entry(id).read(history)
export function useTeam(id?: string, mode: boolean | 'queue' = false) {
  const history = !!mode
  const team = entry(id)
  const data = useSyncExternalStore(team.listen, team.get, team.get)
  useEffect(() => {
    if (!id) return
    clearTimeout(team.timer)
    if (!team.current.loaded || history || team.listeners.size === 1)
      void team.read(history, mode === 'queue')
  }, [id, team, mode, history])
  useEffect(() => {
    if (demo || !history || !data.active) return
    const timer = setTimeout(() => void team.read(true, true), mode === true ? 160 : 900)
    return () => clearTimeout(timer)
  }, [team, history, data, mode])
  return data
}
export async function saveTeam(id: string, members: TeamMember[]) {
  const team = entry(id)
  const revision = team.current.revision
  const next = demo
    ? { members, revision: revision + 1 }
    : await teamRequest<TeamBook>({ op: 'teamSave', id, members, revision })
  team.changed({ members: next.members, revision: next.revision, loaded: true })
}
type InstallItem<Op extends 'teamInstallSkill' | 'teamInstallServer'> = Omit<
  Extract<TeamAsk, { op: Op }>,
  'id' | 'member' | 'revision'
>
export type MemberInstall = InstallItem<'teamInstallSkill'> | InstallItem<'teamInstallServer'>

/** The server checks the same roster revision before and after fetching private files. */
export async function installForMember(
  id: string,
  member: string,
  name: string,
  item: MemberInstall,
) {
  const team = entry(id)
  const { members, revision } = team.current
  if (demo) {
    const kind = item.op === 'teamInstallSkill' ? 'skills' : 'servers'
    const token =
      item.op === 'teamInstallServer' && item.key
        ? item.key
        : crypto.randomUUID().replaceAll('-', '')
    const next = members.map((m) => {
      if (m.id !== member) return m
      const updated = addKitItem(m, kind, name)
      if (kind === 'skills') {
        const part = updated.skills
        return { ...updated, skills: { ...part, packages: { ...part.packages, [name]: token } } }
      }
      const part = updated.servers
      return { ...updated, servers: { ...part, keys: { ...part.keys, [name]: token } } }
    })
    return saveTeam(id, next)
  }
  const next = await teamRequest<TeamBook>({ ...item, id, member, revision })
  if (next.revision >= team.current.revision)
    team.changed({ members: next.members, revision: next.revision, loaded: true, error: undefined })
}

type QuestionOp = Extract<TeamAsk, { op: 'teamAsk' | 'teamStop' | 'teamForget' }>
// Opening the full terminal continues the same chat. Its lifetime follows
// that visit to Sessions, without affecting terminals opened independently.
export function transferChat(ctx: Ctx, key: string, turn: string) {
  entry(ctx.a.id).sessionChat = { key, turn }
}

export function useTransferredChat(ctx: Ctx) {
  useEffect(() => {
    // Take ownership on arrival, even if the team cache expires during a long visit.
    const team = teams.get(ctx.a.id)
    if (!team?.sessionChat) return
    const { key, turn } = team.sessionChat
    team.sessionChat = undefined
    return () => leaveChat(ctx, key, turn)
  }, [ctx.a.id])
}

/** Returning to a live chat cancels cleanup even without sending another message. */
export function enterChat(ctx: Ctx, key: string) {
  if (demo) return
  const id = ctx.a.id
  const team = entry(id)
  void team
    .visit(key, async () => {
      if (team.sending.has(key)) return
      const { repaired } = await teamRequest<{ ok: true; repaired: boolean }>({
        op: 'teamEnter',
        id,
        key,
      })
      if (!repaired) return
      await team.pending
      await team.read(true)
    })
    .catch(ctx.fail)
}

/** The server checks the last turn so slow cleanup cannot close a new conversation. */
export function leaveChat(ctx: Ctx, key: string, turn: string) {
  if (demo) return
  const id = ctx.a.id
  // A new bubble may be visible before its terminal has been registered.
  // Close against the saved turn, even when the user leaves immediately.
  const team = entry(id)
  const posting = team.sending.get(turn)
  const previous =
    posting && team.current.questions.find((q) => q.id !== turn && (q.parent ?? q.id) === key)
  void team
    .visit(key, async (current) => {
      const saved = posting
        ? await posting.then(
            () => turn,
            () => previous?.id,
          )
        : turn
      if (!saved || !current()) return
      await teamRequest({ op: 'teamLeave', id, key, turn: saved })
      void ctx.terminals.refresh()
      if (!team.listeners.size || !current()) return
      await team.pending
      await team.read(true)
    })
    .catch(ctx.fail)
}

/** Dispatch each message immediately. The composer never waits for a reply or a history read. */
export async function sendChat(q: Extract<TeamAsk, { op: 'teamAsk' }>, client: Client) {
  const team = entry(q.id)
  const members = new Map(team.current.members.map((m) => [m.id, m]))
  const message: TeamQuestion = {
    id: q.key,
    at: Date.now(),
    text: q.text,
    parent: q.parent,
    files: q.files,
    mode: 'ask',
    live: !demo,
    answers: q.members.map((member) => ({
      member,
      name: members.get(member)?.name ?? member,
      client: members.get(member)?.client ?? client,
      state: q.skipped?.includes(member) ? 'skipped' : 'sending',
    })),
  }
  const sent = demo ? questionRequest(q, client) : teamRequest<{ ok: true }>(q)
  team.sending.set(q.key, sent)
  team.changed({ questions: [message, ...team.current.questions], active: true })
  try {
    await sent
    if (demo) team.sending.delete(q.key)
    else if (!team.pending && team.sending.has(q.key)) void team.read(true, true)
  } catch (error) {
    // A successful poll is authoritative even if the acknowledgement was lost.
    if (!team.sending.delete(q.key)) return
    const questions = team.current.questions.filter((row) => row.id !== q.key)
    team.changed({ questions, active: questions.some((row) => row.answers.some(inProgress)) })
    throw error
  }
}

export async function questionRequest(q: QuestionOp, client?: Client) {
  if (!demo) {
    await teamRequest<{ ok: true }>(q)
    const team = entry(q.id)
    await team.pending
    await team.read(true)
    return
  }
  const { playSample } = await import('../../demo/teamQuestions')
  const team = entry(q.id)
  playSample(
    q,
    team.get,
    (questions) =>
      team.changed({
        questions,
        active: questions.some((r) => r.answers.some(inProgress)),
      }),
    client,
  )
}
export type NoteRequest = Extract<TeamAsk, { op: 'teamMemory' }>['request']
const samples = new Map<string, TeamNote[]>()
/** The notes as they were before each change to a sample. */
const before = new Map<string, TeamNote[]>()
function sampleChange(
  notes: TeamNote[],
  { op, id, title, text = '', search, token = '' }: NoteRequest,
) {
  const said = { text, title: title || text.slice(0, 60) }
  const one = (next: (n: TeamNote) => TeamNote[]) =>
    notes.flatMap((n) => (n.id === id ? next(n) : n))
  if (op === 'add') return [{ id: crypto.randomUUID(), own: true, ...said }, ...notes]
  if (op === 'edit') return one((n) => [{ ...n, ...said, search: search ?? n.search }])
  if (op === 'share') return one((n) => [{ ...n, own: false }])
  if (op === 'delete') return one(() => [])
  return op === 'undo' ? (before.get(token) ?? notes) : notes
}
export async function notesFor(id: string, member: string, request: NoteRequest) {
  if (!demo) return teamRequest<TeamNotes>({ op: 'teamMemory', id, member, request })
  const key = id + '/' + member
  const was = samples.get(key) ?? []
  const notes = sampleChange(was, request)
  const token = notes === was ? undefined : crypto.randomUUID()
  if (token) before.set(token, was)
  samples.set(key, notes)
  // Share also makes this note visible to the other members in the same sample project.
  const others = [...samples].flatMap(([k, list]) =>
    k !== key && k.startsWith(id + '/') ? list.filter((n) => !n.own) : [],
  )
  return { shared: true, token, notes: [...notes, ...others] }
}
