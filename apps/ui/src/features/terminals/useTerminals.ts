import type { AgentTerminal, ChatActivity, LiveRun } from '@fledgent/contracts'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { opened } from '../../app/useOpening'
import { useI18n } from '../../i18n/I18nProvider'
import { share } from '../../lib/share'
import { unseen } from '../../lib/sight'
import { useLocal } from '../../lib/useLocal'
import { useShared, useSteady } from '../../lib/useSteady'
import { terminal } from '../../services/api'
import { lookOf } from '../running/ownRuns'
import { trayOn } from '../tray/store'
import { chatEvent, chatId } from './chatNews'
import { type Mood, moodOf, type Spot } from './model'

/**
 * How often the sessions are asked for: on their page, while some run, and else. While nobody sees the
 * page, one that works can still have news for the user.
 */
const near = 1200
const far = 4000
const away = 5000
const rare = 15000

export type View = 'one' | 'all'
/** Something that the user should hear about, or `seen` when that is no longer needed. */
export type Event = 'waiting' | 'done' | 'failed' | 'seen'

function eventOf(before: Mood | undefined, now: Mood, seen: boolean): Event | undefined {
  if (seen) return 'seen'
  // At the first look everything is new, but only a question still needs the user.
  if (now === 'waiting') return before === now ? undefined : 'waiting'
  if (before === 'working' && now === 'idle') return 'done'
  if (before && before !== now && now === 'failed') return 'failed'
  return before && before !== now ? 'seen' : undefined
}

/** Follows the agents in the terminals of the app, on every page. */
export function useTerminals(
  open: boolean,
  /** The projects in their order, which the list follows. */
  agents: { id: string }[],
  tell: (x: AgentTerminal, what: Event) => void,
  tellChat: (chat: ChatActivity, what: Event) => void,
  /** The project whose sessions are on the page. Without it the page has those of all. */
  only?: string,
) {
  const { t } = useI18n()
  const [found, setList] = useState<AgentTerminal[]>([]),
    [ready, setReady] = useState(false),
    [picked, choose] = useState<{ id?: string; explicit?: boolean }>({}),
    [spot, setSpot] = useState<Spot>(),
    [view, setView] = useState<View>('one'),
    /** One that is in view on another page. */
    [watched, watch] = useState<string>(),
    /** The chats in view, with a space between them. */
    [reading, watchChat] = useState<string>(),
    [chats, setChats] = useState<ChatActivity[]>([]),
    /** Sessions that finished their work while nobody was looking. */
    [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const asking = useRef<Promise<void>>(undefined),
    previous = useRef<Map<string, ChatActivity>>(undefined),
    moods = useRef(new Map<string, Mood>()),
    /** Sessions that a message is about. */
    told = useRef(new Map<string, AgentTerminal>()),
    latest = useRef<AgentTerminal[]>([])
  const all = useMemo(() => {
    const place = new Map(agents.map((a, i) => [a.id, i]))
    const of = (x: AgentTerminal) => place.get(x.agent) ?? agents.length
    // Those that run keep their place. Of the ended ones, the last is the most wanted.
    const sorted = [...found].sort(
      (a, b) =>
        of(a) - of(b) ||
        +!!a.ended - +!!b.ended ||
        (a.ended && b.ended ? b.ended.at - a.ended.at : a.since - b.since),
    )
    // A run of Fledgent itself has no client that would tell about it.
    return sorted.map((x) => {
      if (!x.run) return x
      const look = lookOf(x.run, t)
      const member = x.run.member && { member: x.run.member, memberName: x.run.memberName }
      return { ...x, ...member, title: look.title!, ...(!x.ended && { look }) }
    })
  }, [found, agents, t])
  const list = useShared(useLocal(all))
  // A closed session leaves its place to one that needs the user, or else to the newest one.
  const listed = (x: AgentTerminal) => !only || x.agent === only
  /** What Fledgent does itself only comes first when there is nothing else. */
  const newest = (ok: (x: AgentTerminal) => boolean) =>
    found.findLast((x) => !x.run && ok(x)) ?? found.findLast(ok)
  const chosen = (
    list.find((x) => x.id === picked.id && listed(x)) ??
    list.find((x) => moodOf(x) === 'waiting' && listed(x)) ??
    newest((x) => !x.ended && listed(x)) ??
    newest(listed)
  )?.id
  const now = useRef({ open, view, chosen, watched, tell, listed, reading, tellChat })
  now.current = { open, view, chosen, watched, tell, listed, reading, tellChat }

  function takeChats(next: ChatActivity[]) {
    const { reading, tellChat } = now.current
    const before = previous.current
    previous.current = new Map(next.map((chat) => [chatId(chat), chat]))
    for (const [key, chat] of previous.current) {
      const event = chatEvent(before?.get(key), chat, !before)
      if (event) tellChat(chat, reading?.split(' ').includes(key) && !unseen() ? 'seen' : event)
    }
    for (const [key, old] of before ?? [])
      if (!previous.current.has(key) && old.mood === 'waiting') tellChat(old, 'seen')
    setChats((old) => share(old, next))
  }
  useEffect(() => {
    if (!reading) return
    const read = () => {
      for (const key of reading.split(' ')) {
        const chat = previous.current?.get(key)
        if (chat && !unseen()) now.current.tellChat(chat, 'seen')
      }
    }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [reading])

  const take = useCallback((next: AgentTerminal[], later = false) => {
    const { open, view, chosen, watched, tell, listed } = now.current
    latest.current = next
    const before = moods.current
    moods.current = new Map(next.map((x) => [x.id, moodOf(x)]))
    const done = new Set<string>(),
      beside = (x: AgentTerminal) => x.id === watched && !unseen(),
      here = (x: AgentTerminal) => (open && !unseen() && listed(x)) || beside(x),
      looked = (x: AgentTerminal) => beside(x) || (here(x) && (view === 'all' || x.id === chosen))
    for (const x of next) {
      // A chat or background job has its own notification and unread count.
      if (x.run || x.chat) {
        if (told.current.delete(x.id)) tell(x, 'seen')
        continue
      }
      const mood = moods.current.get(x.id)!,
        seen = looked(x)
      const event = eventOf(before.get(x.id), mood, seen)
      // On the page itself the list says it.
      if (event && event !== 'seen' && !here(x)) {
        tell(x, event)
        told.current.set(x.id, x)
      } else if ((event || here(x)) && told.current.delete(x.id)) tell(x, 'seen')
      if (event === 'done') done.add(x.id)
    }
    for (const [id, x] of told.current)
      if (!moods.current.has(id)) {
        told.current.delete(id)
        tell(x, 'seen')
      }
    setFresh((old) => {
      for (const x of next)
        if (!x.chat && old.has(x.id) && !looked(x) && moods.current.get(x.id) === 'idle') done.add(x.id)
      return done.size === old.size && [...done].every((id) => old.has(id)) ? old : done
    })
    const show = () => setList((old) => share(old, next))
    // Whoever has asked for them needs them now. Else the page goes on, and they are drawn beside it.
    if (later) startTransition(show)
    else show()
    setReady(true)
  }, [])
  const refresh = useCallback(async (later = false) => {
    await opened
    // An answer on its way can be older than what has just been changed.
    await asking.current
    asking.current ??= terminal
      .list(takeChats)
      .then((next) => take(next, later))
      // The next question can have an answer again. An open terminal shows its own problems.
      .catch(() => {})
      .finally(() => {
        asking.current = undefined
      })
    return asking.current
  }, [])

  const running = list.some((x) => !x.ended),
    works = list.some((x) => !x.run && moodOf(x) === 'working')
  useEffect(() => {
    let timer = 0,
      stopped = false
    async function next() {
      clearTimeout(timer)
      // The icon beside the clock shows how they are doing also while nobody sees the page.
      const dark = unseen()
      if (!dark || trayOn()) await refresh(true)
      const pause = dark ? (works ? away : rare) : open || watched ? near : running ? far : rare
      if (!stopped) timer = window.setTimeout(next, pause)
    }
    const seen = () => {
      if (!unseen()) void next()
    }
    void next()
    document.addEventListener('visibilitychange', seen)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [open, watched, running, works, refresh])
  useEffect(() => {
    if (!open || !ready) return
    // The page stays with this one, whatever the others do.
    if (chosen !== picked.id) choose({ id: chosen })
    // What is looked at now is no longer news.
    take(found)
  }, [open, view, chosen])

  return useSteady({
    list,
    ready,
    /** The session that has the keyboard. */
    chosen,
    /** The user picked this session, so the project should not open another one by default. */
    explicit: picked.id === chosen && !!picked.explicit,
    /** Also one that has just been started. */
    find: (id: string) => latest.current.find((x) => x.id === id),
    /** What this work has asked a client since then, in one project or anywhere. */
    async runOf(op: LiveRun['op'], since: number, agent?: string) {
      await refresh()
      const its = (x: AgentTerminal) => x.run?.op === op && x.since >= since
      return latest.current.findLast((x) => its(x) && (!agent || x.agent === agent))?.id
    },
    choose(id: string) {
      setSpot(undefined)
      choose({ id, explicit: true })
    },
    /** Shown in place of the terminal: a part of its work, or a session of another window. */
    spot: spot?.kind === 'stored' && spot.agent !== only ? undefined : spot,
    look(next: Spot) {
      setSpot(next)
      if (next.kind === 'task') choose({ id: next.terminal, explicit: true })
    },
    view,
    setView,
    /** Tells which session is in view on another page. Nobody needs a message about that one. */
    watch,
    watchChat,
    chats,
    fresh,
    refresh: () => refresh(),
  })
}
export type Terminals = ReturnType<typeof useTerminals>
