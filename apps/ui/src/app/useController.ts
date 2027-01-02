import { startTransition, useCallback, useEffect, useMemo, useOptimistic, useRef, useState } from 'react'
import type {
  AgentTerminal,
  ChatActivity,
  Client,
  Progress,
  Request,
  Snapshot,
  View,
} from '@fledgent/contracts'
import { message, toText, type Text, type Translator } from '@fledgent/i18n'
import { localizeSample } from '../demo/localize'
import { useI18n } from '../i18n/I18nProvider'
import { changes, lastChange } from '../features/grow/changes'
import { setUpMessage } from '../features/apps/model'
import { reread } from '../features/memory/store'
import { cardOf, keepCards, lastCards } from '../features/projects/card'
import { setups } from '../features/setup/store'
import { wantTidy } from '../features/memory/tidy/useTidy'
import { doneText } from '../features/storage/model'
import { pageOf, showsItself, titleOf, type Notice, type Started } from '../features/notices/model'
import { useNotices } from '../features/notices/useNotices'
import { aboutWork, chatId, chatTarget, chatText } from '../features/terminals/chatNews'
import { eventText, keyOf, nameOf } from '../features/terminals/model'
import { useOutside } from '../features/terminals/useOutside'
import { useTerminals, type Event } from '../features/terminals/useTerminals'
import { outcomeOf as resultOf } from '../lib/evaluation'
import { inField } from '../lib/fields'
import { clientsHere, preferred } from '../lib/here'
import { fetchKept, forgetAfter, sortOut } from '../lib/kept/kept'
import { share } from '../lib/share'
import { unseen } from '../lib/sight'
import { foundHere } from '../lib/useClients'
import { useLocal } from '../lib/useLocal'
import { useMoment } from '../lib/useSecond'
import { useSteady } from '../lib/useSteady'
import { projectHost, type AppSetup } from '../services/host'
import { demo, news, rpc } from '../services/api'
import { isMain, type Ctx, type MemoryRequest, type Op, type Outcome, type Page } from './context'
import { doneMessage } from './doneMessage'
import { modeFor, pageIn } from './modes'
import { useAutoScan } from './useAutoScan'
import { useEvaluation } from './useEvaluation'
import { useTray } from '../features/tray/useTray'
import { openWork, setDesk } from '../features/work/store'
import { useUpdateMessages } from '../features/update/useUpdateMessages'

const refreshEvery = 8000
/** After its last sign of life a test in the background still has to save what it found. */
const settling = 1500
/** These read history or run an engine. The rest of the app stays usable meanwhile. */
const longOps: readonly Request['op'][] = [
  'scan',
  'quickLearn',
  'answers',
  'distill',
  'costScan',
  'readDocuments',
  'checkSkills',
  'testSkills',
  'useApp',
  'storageChange',
  'storageClean',
]
/** These mean the same after the background process has changed the agent. */
const repeatable: readonly Request['op'][] = [
  'scan',
  'quickLearn',
  'readDocuments',
  'checkSkills',
  'documents',
  'grow',
  'auto',
  'autoProfiles',
  'runDefaults',
  'launch',
  'freehand',
  'onDemand',
  'messages',
  'messageLimit',
  'serverUse',
  'skillUse',
  'sleepAuto',
  'testDrafts',
  'stopTests',
  'documentDraft',
  'review',
  'useApp',
  'removeAgent',
  'setIcon',
  'setMode',
  'syncShare',
  'syncSolve',
  'syncUndo',
  'syncLeave',
  'syncAuto',
  'setUp',
]
/** While a project is added, its page shows by itself what these have done. */
const settles: readonly Request['op'][] = ['setUp', 'syncSolve', 'syncUndo']
async function ask(r: Request) {
  try {
    return await rpc(r)
  } catch (e) {
    const problem = toText(e)
    if (!repeatable.includes(r.op) || !('id' in r)) throw e
    if (typeof problem === 'string' || problem.code !== 'versionChanged') throw e
    const now = (await rpc({ op: 'list' })).agents.find((x) => x.id === r.id)
    if (!now) throw e
    return rpc({ ...r, version: now.version })
  }
}
/** Turning on automatic learning also learns at once, so it is shown as that. */
function longOf(r: Request): Request['op'] | undefined {
  if (r.op === 'grow' && r.now) return r.documents ? 'readDocuments' : 'quickLearn'
  return longOps.includes(r.op) ? r.op : undefined
}
/** Two of these read everything on the computer. Any other long work is about one agent. */
function aboutOf(r: Request) {
  return r.op === 'checkSkills' || (r.op === 'costScan' && r.all) || !('id' in r) ? undefined : r.id
}
const dialogOpen = () => !!document.querySelector('dialog[open]')
/** The user has ended the run of a client that this work needed. */
function wasStopped(why: unknown) {
  const text = toText(why)
  return typeof text !== 'string' && text.code === 'runStopped'
}
/** Learning can end with nothing to show, so its result needs more than a short message. */
function outcomeOf(r: Request): Outcome | undefined {
  if (r.op === 'quickLearn') return { id: r.id, from: 'sessions' }
  return r.op === 'readDocuments' ? { id: r.id, from: 'documents', topic: r.topic } : undefined
}

/** Application state: the data snapshot, navigation, requests and messages. */
export function useController() {
  const { t, fmt, locale } = useI18n()
  const resume = projectHost?.resumeSetup
  const destination = resume && resume !== 'project' ? resume : undefined
  const initialPage = !destination
    ? 'projects'
    : 'app' in destination
      ? 'apps'
      : 'settings' in destination
        ? 'appSettings'
        : 'agentApps'
  const [snapshot, setSnapshot] = useState<Snapshot>({ agents: [], cli: '' }),
    [id, select] = useState(destination && 'agent' in destination ? destination.agent : ''),
    [wanted, setPage] = useState<Page>(initialPage),
    [tab, setTab] = useState(''),
    [appExample, setAppExample] = useState(
      destination && 'app' in destination ? destination.example : undefined,
    ),
    [appClientReady, setAppClientReady] = useState(false),
    [mapKey, resetMap] = useState(0),
    [focusSkill, setFocusSkill] = useState(''),
    [chosen, choose] = useState<Client>(),
    /** A project is being added, or the setup of this one goes on. */
    [adding, setAdding] = useState<{ id?: string; returnTo?: AppSetup; connected?: boolean } | undefined>(
      resume ? { returnTo: destination, connected: true } : undefined,
    ),
    [editingIcon, setEditingIcon] = useState<string>(),
    [searching, setSearching] = useState(false),
    [error, fail] = useState<Text>(''),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [started, setStarted] = useState<Started[]>([]),
    [outcome, setOutcome] = useState<Outcome>(),
    [starting, setStarting] = useState<{ id?: string; client?: Client }>()
  /** Where the user is on the way to. It is the same as `page` and `id` once that page is there. */
  const [aimedPage, aimPage] = useOptimistic(wanted),
    [aimedAgent, aimAgent] = useOptimistic(id)
  /** A project can be opened in the same moment in which it arrives. */
  const arrived = useRef(snapshot.agents)
  const update = useCallback((next: Snapshot) => {
    arrived.current = next.agents
    setSnapshot((old) => share(old, next))
  }, [])
  /** The state on the screen. The regular update asks only for what is different. */
  const mark = useRef<string>(undefined)
  mark.current = snapshot.mark
  const lock = useRef(false),
    // One long request for each agent, and one for the whole computer.
    longLocks = useRef(new Set<string | undefined>()),
    shown = useRef({ page: wanted, id, adding }),
    main = useRef<HTMLElement>(null)
  const notices = useNotices()
  useUpdateMessages(ready, notices.flash)
  const db = useLocal(snapshot)
  useEffect(() => {
    // Only an answer has a mark, so a start that failed does not forget them.
    if (!snapshot.mark) return
    const timer = setTimeout(() => keepCards(db.agents.map((a) => cardOf(a, t))), 1000)
    return () => clearTimeout(timer)
  }, [db.agents, !snapshot.mark])
  useEffect(() => {
    if (snapshot.mark) sortOut(snapshot.agents.map((a) => a.id))
  }, [!snapshot.mark])
  // For the pages that are about the whole computer. All projects are told the same.
  useEffect(() => foundHere(snapshot.agents[0]?.available), [snapshot.agents[0]?.available])
  const index = Math.max(
      0,
      db.agents.findIndex((a) => a.id === id),
    ),
    a = db.agents[index]
  // Another type of project can have other pages, and somebody can change it while one of them is open.
  const placeOf = (page: Page, of?: View) => (isMain(page) || !of ? page : pageIn(modeFor(of), page)),
    page = placeOf(wanted, a)
  shown.current = { page, id: a?.id ?? '', adding }
  const onScreen = () => (isMain(shown.current.page) ? undefined : shown.current.id || undefined)
  const own = isMain(page) ? undefined : started.find((s) => s.id === a?.id),
    doing = (own ?? started.find((s) => !s.id))?.op
  const { reading, readAgain } = useAutoScan({
    a: ready && !isMain(page) ? a : undefined,
    busy: !!doing,
    ask,
    update,
    fail,
  })

  const inProject = page === 'agentTerminals',
    onTerminals = inProject || page === 'terminals'
  const tell = (x: AgentTerminal, what: Event) => {
    const topic = 'terminal:' + x.id
    if (what === 'seen') return notices.drop(topic)
    const { id, page } = shown.current
    notices.add(
      {
        id: x.agent,
        topic,
        unread: true,
        asks: what === 'waiting',
        say: (t) => t(eventText[what], { title: nameOf(demo ? localizeSample(x, t) : x) }),
        open: { label: (t) => t('terminals.open'), run: () => openTerminal(x.id) },
      },
      // The map shows the question itself.
      what === 'waiting' && page === 'running' && id === x.agent,
    )
  }
  // It would cover the question that it is about.
  const { latest } = notices
  useEffect(() => {
    if (page === 'running' && latest?.asks && latest.id === a?.id) notices.hide()
  }, [page, a?.id])
  function openNotification(target: string) {
    const chat = chatTarget(target)
    if (!chat) return void openTerminal(target)
    notices.drop('terminal:' + target)
    const about = terminals.chats.find((x) => chatId(x) === target)?.work
    if (!about) return switchTo(chat.agent, 'team', chat.question)
    // Without a page for the work, its session is where the answer is.
    const area = modeFor(arrived.current.find((x) => x.id === chat.agent)).work
    if (!area) return switchTo(chat.agent, 'agentTerminals')
    openWork(chat.agent, about)
    setDesk(chat.agent, { front: 'chat', chat: true })
    switchTo(chat.agent, area.one)
  }
  function tellChat(chat: ChatActivity, what: Event) {
    const target = chatId(chat)
    const topic = 'terminal:' + target
    if (what === 'seen') return notices.drop(topic)
    notices.add({
      id: chat.agent,
      topic,
      unread: true,
      asks: what === 'waiting',
      say: (t) =>
        chat.work
          ? t(aboutWork[what], { name: chat.work.split('/').at(-1)! })
          : t(chatText[what]),
      open: { label: (t) => t('questions.openChat'), run: () => openNotification(target) },
    })
  }
  const terminals = useTerminals(onTerminals, db.agents, tell, tellChat, inProject ? a?.id : undefined)
  useTray(ready && terminals.ready, terminals.list, db.agents, notices.list, openNotification, terminals.chats)
  // The sample has them on every page, because its projects have no folder to look at.
  // The project grid also shows what the agents are doing in other windows.
  const some = db.agents.length > 0,
    near = onTerminals || page === 'tasks' || page === 'team' || demo || (page === 'projects' && some)
  const outside = useOutside(near ? 'near' : some ? 'far' : undefined, {
    async arrived(next, show) {
      await terminals.refresh()
      if (show) openTerminal(next)
      // Its folder can have become a project.
      refresh()
    },
    fail: (e) => fail(toText(e)),
  })
  /** In a project its own sessions open on the tab there. The others need the page for all. */
  async function openTerminal(next: string, task?: string) {
    // The page would show another one in place of a session that the list does not have yet.
    if (!terminals.find(next)) await terminals.refresh()
    const { page, id } = shown.current
    if (task) terminals.look({ kind: 'task', terminal: next, id: task })
    else terminals.choose(next)
    go(!isMain(page) && terminals.find(next)?.agent === id ? 'agentTerminals' : 'terminals')
  }

  /** From work that failed to what its client has said, which is mostly the reason. */
  async function answersOf(op: Request['op'], since: number, agent?: string): Promise<Notice['open']> {
    const run = await terminals.runOf(op, since, agent)
    return run ? { label: (t) => t('terminals.openRun'), run: () => openTerminal(run) } : undefined
  }

  /**
   * A large page takes a moment. The menu and the tabs show at once where it goes, and what is on the
   * screen stays and moves until the new page is there.
   */
  function go(p: Page, part = '', skill = '') {
    startTransition(() => {
      aimPage(p)
      setAdding(undefined)
      setPage(p)
      setTab(part)
      setAppExample(undefined)
      setAppClientReady(false)
      setFocusSkill(skill)
    })
    fail('')
    // Another page starts at its top by itself.
    if (main.current && p === shown.current.page) main.current.scrollTop = 0
  }
  function showMap() {
    startTransition(() => {
      go('home')
      resetMap((x) => x + 1)
    })
  }
  /** Without a page it opens on the one that its type begins with. */
  const homeOf = (id: string) => modeFor(arrived.current.find((x) => x.id === id)).home
  function switchTo(next: string, to: Page = homeOf(next), part = '') {
    fetchKept(next)
    startTransition(() => {
      aimAgent(next)
      select(next)
      choose(undefined)
      go(to, part)
    })
  }
  /**
   * The list below the name changes only the agent. The page stays, so the two can be compared. A work page
   * leads to the one of the other project, see `pageIn`.
   */
  function swapTo(next: string) {
    const { page, id } = shown.current
    if (isMain(page)) switchTo(next)
    else if (next !== id) switchTo(next, page)
  }
  /** Opens what a message is about. */
  function follow({
    id: about,
    op,
    outcome: result,
    open,
  }: Pick<Notice, 'id' | 'op' | 'outcome' | 'open'>) {
    if (open) return open.run()
    if (result) return setOutcome(result)
    const next = pageOf(op, about)
    if (!next) return
    if (about && about !== a?.id) switchTo(about)
    go(next)
  }
  /** Opens what can be better in the memories of a project, or of all places. */
  function showTidy(place?: string | null) {
    if (db.agents.some((x) => x.id === place)) switchTo(place!, 'memory')
    else go('machineMemory', place ?? '')
    wantTidy()
  }
  /** Work that this window did not start has ended: learning in the background, or a terminal. */
  async function ended({ op, id: about, auto, since }: Progress) {
    const from = op === 'drive' ? 'sessions' : 'documents',
      tested = op === 'drive' || op === 'testDrafts'
    if (!tested && !(op === 'readDocuments' && auto)) return
    await new Promise((resolve) => setTimeout(resolve, settling))
    const data = await rpc({ op: 'list' }).catch(() => undefined),
      x = data?.agents.find((v) => v.id === about)
    if (!data || !x) return
    update(data)
    // A run begins a moment before or after the work that is shown for it.
    const saved = x.evaluation?.[from],
      run = tested && saved && saved.since > since - settling ? saved : undefined
    const failed = !tested
        ? x.documents?.error
        : op === 'drive'
          ? run?.items.find((i) => i.state === 'failed')?.problem
          : run && x.documents?.halted?.problem,
      change = lastChange(x, from),
      detail = !tested && change && change.at >= since ? change.detail : undefined
    const notice = { id: about, op, unread: true },
      // Whoever is on the page with the skills sees it there.
      seen = shown.current.id === about && showsItself(op, about, shown.current.page)
    if (failed && wasStopped(failed)) return
    if (failed) {
      const open = await answersOf(op, since, about)
      notices.add({
        ...{ ...notice, failed, open },
        say: (t) => t('notices.failed', { work: titleOf(op)(t) }),
      })
    } else if (detail)
      notices.add({ ...notice, say: (t) => t('notices.changed', { changes: changes(detail, t) }) }, seen)
    else if (run && resultOf(run, t))
      notices.add({ ...notice, say: (t) => t('notices.tested', { result: resultOf(run, t) }) }, seen)
    // Documents change all the time, and most changes teach nothing.
    else if (op === 'drive') notices.add({ ...notice, say: (t) => t('notices.driveEnded') }, seen)
  }
  /** Waits for an open dialog, because the user can be typing in it. */
  async function present(next: Outcome) {
    while (dialogOpen()) await new Promise((resolve) => setTimeout(resolve, 400))
    setOutcome(next)
  }
  async function submit(r: Request, quiet = false, failed?: (why: Text) => void) {
    const long = longOf(r),
      about = aboutOf(r),
      // The page that a message leads to can belong to an agent, also when the work does not.
      from = 'id' in r ? r.id : undefined,
      began = Date.now()
    /** The user is on the page that shows how this work goes. */
    const watched = () =>
      settles.includes(r.op) && shown.current.adding
        ? true
        : shown.current.id === from && showsItself(long ?? r.op, from, shown.current.page)
    if (long ? longLocks.current.has(about) : lock.current) {
      if (!quiet) notices.flash({ say: (t) => t('app.busy') })
      failed?.('')
      return false
    }
    if (long) longLocks.current.add(about)
    else lock.current = true
    if (!quiet) {
      if (long) {
        setStarted((old) => [...old, { op: long, id: about, since: Date.now() }])
        if (!watched()) notices.flash({ id: about, op: long, say: titleOf(long), started: true })
      } else setBusy(true)
      fail('')
    }
    try {
      const answer = quiet && r.op === 'list' ? await news(mark.current, onScreen()) : await ask(r)
      if (!answer) return true
      forgetAfter(r.op, 'id' in r ? r.id : undefined)
      const { storage: done, memory: _, ...data } = answer
      // Nobody waits for the regular update, so what somebody does meanwhile goes first.
      if (quiet) startTransition(() => update(data))
      else update(data)
      if (!quiet) {
        // A long request can finish after the user has moved on. Leave that screen alone.
        const same = shown.current.page === page && shown.current.id === (a?.id ?? '')
        if (same && ['distill', 'resolve', 'drive', 'readDocuments'].includes(r.op))
          main.current?.scrollTo(0, 0)
        const found = outcomeOf(r),
          learner = data.agents.find((x) => x.id === found?.id)
        // On its own page a new draft is visible already, and so it is on the page with all of them.
        const pages: Page[] = [found?.from === 'documents' ? 'documents' : 'studio', 'grown']
        // The first page shows what has come of it in its nodes, and nothing opens over them.
        const inPlace = shown.current.page === 'home' && shown.current.id === learner?.id
        const visible =
          inPlace ||
          (!!learner &&
            shown.current.id === learner.id &&
            pages.includes(shown.current.page) &&
            (found?.from === 'documents'
              ? !!learner.documents?.last?.drafts
              : learner.trial?.mode === 'sleep'))
        // Whoever has moved on finds the result in the message.
        const now = !!found && !visible && same
        if (now) void present(found)
        if (found)
          notices.add(
            {
              id: from,
              op: long,
              outcome: visible ? undefined : found,
              unread: !same,
              say: (t) => t(found.from === 'sessions' ? 'notices.learned' : 'notices.documentsRead'),
            },
            now || (visible && !inPlace),
          )
        else if (r.op !== 'list')
          notices.add(
            {
              id: r.op === 'removeAgent' ? undefined : from,
              op: r.op,
              unread: !!long && !same,
              say:
                r.op === 'useApp'
                  ? setUpMessage(r, data)
                  : done
                    ? (t) => doneText(r.op === 'storageChange' ? r.act : 'clean', done, t, fmt)
                    : doneMessage(r, demo),
            },
            watched(),
          )
      }
      return true
    } catch (e) {
      failed?.(toText(e))
      if (long && !quiet) {
        // Whoever has stopped it knows why it ended.
        if (wasStopped(e)) {
          notices.flash({ say: (t) => t('app.done_stopTests') })
          return false
        }
        const say = (t: Translator) => t('notices.failed', { work: titleOf(long)(t) }),
          open = await answersOf(long, began, from)
        notices.add({ id: from, op: long, failed: toText(e), open, unread: true, say })
        return false
      }
      fail(toText(e))
      if (main.current && shown.current.page === page) main.current.scrollTop = 0
      return false
    } finally {
      setReady(true)
      if (long) {
        longLocks.current.delete(about)
        setStarted((old) => old.filter((s) => s.id !== about))
      } else {
        lock.current = false
        setBusy(false)
      }
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      notices.flash({ say: (t) => t('app.copied') })
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      document.body.append(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      notices.flash({ say: (t) => t(ok ? 'app.copied' : 'app.copyManually') })
    }
  }
  // What happened before this window was open is on the page of the memories.
  const tidied = snapshot.tidied,
    known = useRef<number>(undefined)
  useEffect(() => {
    if (!ready) return
    const old = known.current
    known.current = tidied?.at ?? 0
    if (old === undefined || !tidied || tidied.at === old) return
    reread()
    notices.add({
      id: tidied.place ?? undefined,
      ...{ topic: 'tidied', unread: true },
      say: (t) => t('tidy.did', { count: tidied.count }),
      open: { label: (t) => t('tidy.showDone'), run: () => showTidy(tidied.place) },
    })
  }, [ready, tidied?.at])
  useEffect(() => {
    void submit({ op: 'list' })
    const interval = window.setInterval(() => {
      if (!demo && !unseen() && !dialogOpen()) void submit({ op: 'list' }, true)
    }, refreshEvery)
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !dialogOpen()) {
        e.preventDefault()
        setSearching(true)
      }
      if (e.key !== 'Escape' || dialogOpen()) return
      // Beside a terminal, Escape is meant for the agent and must not leave the page.
      const { page, adding } = shown.current,
        stays = isMain(page) || page === 'agentTerminals' || !!adding
      if (inField(e)) (e.target as HTMLElement).blur()
      else if (!stays) go('home')
    }
    document.addEventListener('keydown', key)
    return () => {
      clearInterval(interval)
      document.removeEventListener('keydown', key)
    }
  }, [])

  const send = (r: Op) => submit({ ...r, id: a.id, version: a.version })
  const refresh = () => void submit({ op: 'list' }, true)
  // Tests of new skills go on in the background. Their steps are asked for on their own.
  const evaluation = useEvaluation(isMain(page) ? undefined : a, refresh)
  const agent = useMemo(() => a && { ...a, evaluation }, [a, evaluation]),
    today = useMoment((now) => new Date(now).toDateString())
  const ctx: Ctx = useSteady<Ctx>({
    db,
    today,
    submit,
    async addProject(r) {
      const known = new Set(db.agents.map((x) => x.id)),
        data = await rpc(r)
      update(data)
      return data.agents.find((x) => !known.has(x.id))!
    },
    // It has an answer of its own and changes no project, so nothing else has to wait for it.
    async remember(r, quiet) {
      const { memory, ...data } = await ask(r)
      forgetAfter(r.op)
      update(data)
      reread()
      const done = memory!,
        many = done.tokens?.length ?? 0,
        token = done.tokens ?? done.token
      const back = (r: MemoryRequest) => () => void ctx.remember(r).catch(ctx.fail)
      // What was running tells about its end itself.
      if (r.op !== 'memoryStop' && !quiet)
        notices.add({
          op: r.op,
          topic: 'memory',
          say: many > 1 ? (t) => t('tidy.applied', { count: many }) : doneMessage(r, demo),
          undo: token
            ? () => {
                // What became notes for all clients goes back before each has its own memory again.
                const first = ctx.remember({ op: 'memoryRestore', token })
                void (
                  r.op === 'syncShare' ? first.then(() => ctx.remember({ ...r, on: !r.on })) : first
                ).catch(ctx.fail)
              }
            : r.op === 'memoryLeave' && !r.back
              ? back({ ...r, back: true })
              : undefined,
        })
      return done
    },
    async compare(r) {
      const from = shown.current,
        about = { id: db.agents.find((x) => x.id === r.place)?.id, op: r.op }
      const say = titleOf(r.op),
        run = () => showTidy(r.place),
        began = Date.now()
      if (!showsItself(r.op, about.id, from.page)) notices.flash({ ...about, say, started: true })
      try {
        const { memory: done, ...data } = await rpc(r)
        update(data)
        reread()
        const { found = 0, made = 0, missed = 0, stopped } = done!,
          same = shown.current.page === from.page && shown.current.id === from.id
        // Its panel leads to what the client has said.
        if (missed) void terminals.refresh()
        notices.add({
          ...about,
          topic: 'tidy',
          unread: !same && !stopped,
          asks: missed > 0 && !stopped,
          say: (t) => {
            if (stopped) return t('tidy.stopped')
            const all = [
              made && t('tidy.did', { count: made }),
              found && t(made ? 'tidy.asks' : 'tidy.found', { count: found }),
              missed && t('tidy.missed', { count: missed }),
            ].filter(Boolean)
            return all.join(' · ') || t('tidy.foundNone')
          },
          open: {
            label: (t) =>
              t(found ? 'tidy.show' : made ? 'tidy.showDone' : missed ? 'notices.details' : 'tidy.show'),
            run,
          },
        })
        return ''
      } catch (e) {
        const failed = toText(e)
        reread()
        const open = await answersOf(r.op, began, about.id)
        notices.add({
          ...about,
          ...{ topic: 'tidy', failed, open, unread: true },
          say: (t) => t('notices.failed', { work: say(t) }),
        })
        return failed
      }
    },
    async removeProject({ id, version }) {
      if (!(await submit({ op: 'removeAgent', id, version }))) return false
      notices.forget(id)
      setups.forget(id)
      await terminals.refresh()
      return true
    },
    async setUp(r) {
      let problem: Text = ''
      const ok = await submit(r, false, (why) => (problem = why))
      return ok ? '' : problem || message('dataChanged')
    },
    rescanCosts: (live) => submit({ op: 'costScan', all: true, live }),
    setPrice: (rate, remove) => submit({ op: 'price', rate, remove }),
    // A server can take a while to start, so this does not hold up other requests.
    async askTools(key) {
      try {
        update(await rpc({ op: 'routeTools', id: a.id, version: a.version, key }))
        return ''
      } catch (e) {
        return toText(e)
      }
    },
    a: agent,
    working: !!doing,
    doing,
    reading,
    readAgain,
    firstRead: reading === 'scan' && !a.scan.at,
    send,
    refresh,
    go,
    tab,
    appExample,
    appClientReady,
    error,
    // Never one that is not there, as long as another one is.
    client: a && (preferred(clientsHere(a), chosen, a.client) ?? a.client),
    focusSkill,
    openGrown(s) {
      go('grown', '', s.name)
    },
    openSkill(s) {
      go('home', '', s.name)
    },
    choose,
    copy,
    flash: notices.flash,
    fail: (e) => fail(toText(e)),
    cli: db.cli,
    terminals,
    outside,
    run(id, client) {
      if (projectHost?.runUnavailable) return fail(projectHost.runUnavailable(locale))
      fail('')
      setStarting({ id, client })
    },
    openTerminal,
    lookAt(x) {
      const { page, id } = shown.current
      terminals.look({ kind: 'outside', name: keyOf(x) })
      go(!isMain(page) && x.agent === id ? 'agentTerminals' : 'terminals')
    },
    openStored(session, agent) {
      terminals.look({ kind: 'stored', agent: agent ?? undefined, session })
      if (agent) switchTo(agent, 'agentTerminals')
      else go('terminals')
    },
    editIcon(id) {
      fail('')
      setEditingIcon(id)
    },
    openProject: (agent) => switchTo(agent),
    openTasks(agent, part) {
      startTransition(() => {
        if (agent !== id) switchTo(agent, 'tasks')
        go('tasks', part)
      })
    },
    // Adding a project begins with it as long as there is none.
    installClient(returnTo) {
      fail('')
      if (returnTo && 'app' in returnTo) setAppExample(returnTo.example)
      setAdding({ returnTo })
    },
    finishSetup(id) {
      fail('')
      setAdding({ id })
    },
    openResults(agent) {
      if (agent !== a?.id) switchTo(agent)
      go('results')
    },
    openMessages: (agent) => switchTo(agent, 'messages'),
    openMemory: (agent) => switchTo(agent, 'memory'),
  })
  return useSteady({
    ctx,
    page,
    /** The page and the agent that the menu and the tabs show. */
    aim: {
      page: placeOf(aimedPage, db.agents.find((x) => x.id === aimedAgent) ?? a),
      agent: aimedAgent || a?.id,
    },
    /** The projects of the menu. Until the first answer, they are those of the last time. */
    listed: ready ? db.agents : lastCards,
    main,
    mapKey,
    showMap,
    submit,
    /** On the page that its type begins with, or on a specific one. */
    openAgent(next: string, to: Page = homeOf(next)) {
      if (next === a?.id && !isMain(page)) go(to)
      else switchTo(next, to)
    },
    swapTo,
    error,
    clearError: () => fail(''),
    started,
    ended,
    notices,
    follow,
    busy,
    ready,
    starting,
    closeStarting() {
      setStarting(undefined)
      fail('')
    },
    outcome,
    closeOutcome: () => setOutcome(undefined),
    editingIcon: db.agents.find((x) => x.id === editingIcon),
    closeIcon() {
      setEditingIcon(undefined)
      fail('')
    },
    adding,
    startAdding() {
      fail('')
      setAdding({})
    },
    clientReady() {
      if (adding?.returnTo && 'app' in adding.returnTo) setTab(adding.returnTo.app)
      setAppClientReady(!!adding?.returnTo && !('settings' in adding.returnTo))
      setAdding(undefined)
      fail('')
    },
    stopAdding() {
      setAdding(undefined)
      fail('')
    },
    searching,
    setSearching,
  })
}
