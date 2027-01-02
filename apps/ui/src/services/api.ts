import { projectHost } from './host'
import { invoke } from '@tauri-apps/api/core'
import type {
  Ask,
  AskReply,
  Evaluations,
  FindAsk,
  FileLines,
  FileVersion,
  FolderPage,
  ProjectFile,
  ProfileReview,
  FilePlace,
  FilePlan,
  FilesLook,
  FolderLook,
  FoundFiles,
  FoundFolder,
  FoundLines,
  FoundName,
  Guides,
  Live,
  LiveAnswer,
  LiveChanged,
  LiveBuilds,
  LiveContainerLog,
  LiveContainers,
  LiveJobs,
  LiveSource,
  LiveCommitted,
  LiveDiff,
  LiveOf,
  LiveUsual,
  LiveWorks,
  Machine,
  Market,
  MarketAsk,
  MarketDetail,
  MarketNote,
  MarketPick,
  MemoryFull,
  MemoryHits,
  MemoryHome,
  MemoryPage,
  MemoryTidy,
  MemoryUses,
  MessageAsk,
  MessageLook,
  MessagePlace,
  Nearby,
  Progress,
  Reply,
  Results,
  ResultSession,
  ResultText,
  RunModel,
  Request,
  SkillSource,
  Snapshot,
  Unchanged,
  AgentTerminal,
  TerminalNews,
  ChatActivity,
  Client,
  ElsewhereSession,
  ListNews,
  Matches,
  SearchPage,
  SessionFilter,
  SessionQuery,
  StorageParts,
  StorageTotals,
  StoredIds,
  StoredPage,
  TeamSessions,
  StoredSession,
  OpenShell,
  Shell,
  TerminalAsk,
  CompactPage,
  TerminalPage,
  TerminalPart,
  TerminalSize,
  Usage,
  SyncLook,
  WorkAsk,
  WorkItem,
  WorkKind,
  WorkList,
  WrittenAsk,
  WrittenFiles,
} from '@fledgent/contracts'
import { AppError, MessageError, fromCode } from '@fledgent/i18n'
import type * as Sample from '../demo'
import type { TrayNews } from '../features/tray/model'
import type { AppNews } from '../features/update/model'
import { namesWith } from '../lib/namesWith'
import { Latest } from '../lib/news'
import type { Scheme } from '../theme/palette'

export const native = '__TAURI_INTERNALS__' in window
export const standalone = document.documentElement.dataset.demo === 'yes'
export const demo = standalone || location.search === '?sample'

/** Stands in for the computer. It is large, so only the demo has it. */
let sample: typeof Sample
/** Has to be done before the first question. */
export async function prepare() {
  if (!demo) return
  sample = await import('../demo')
  terminal = sample.sampleTerminals
  storage = sample.sampleStorage
  memory = sample.sampleMemory
  preview = sample.samplePreview
  work = sample.sampleWork
  files = sample.sampleFiles
  running = sample.sampleRunning
  finder = sample.sampleFinder
  letters = sample.sampleMessages
}

let token = location.hash.slice(1)
if (!native && !demo && !projectHost) {
  if (token) {
    sessionStorage.setItem('ra', token)
    history.replaceState(null, '', location.pathname)
  } else token = sessionStorage.getItem('ra') || ''
}
// Closing or refreshing the web UI must not leave a reusable key in a headless server.
if (!native && !demo && !projectHost)
  window.addEventListener('pagehide', () => {
    void fetch('/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: '{}',
      keepalive: true,
    }).catch(() => {})
  })

/** Whether there is a window of the system to choose files and folders in. */
export const canPick = native || demo
export const folder = () => (demo ? sample.pickFolder() : invoke<string | null>('folder'))
export const chooseDocuments = () => (demo ? sample.pickFiles() : invoke<string[]>('documents'))
/** The theme of the desktop window, which also keeps its colors for the next start. */
export type Look = { theme: Scheme | null } & Partial<Record<Scheme, { nav?: string; bg?: string }>>
export const dressWindow = (look: Look) => invoke<void>('theme', { look })
/** Left, top, width, height, corners, and whether it is a plate with other things on it. */
type Bone = [number, number, number, number, number, 0 | 1]
export type Point = [x: number, y: number]
export type FirstPage = { size: [number, number]; bones: Bone[] }
/** What the window paints by itself until the page is drawn, see `opening.rs`. */
export const opening = {
  /** Whether that is more than an empty frame. */
  painted: () => invoke<boolean>('painted'),
  /** From now on the page is seen. The answer is where somebody has clicked before that. */
  drawn: () => invoke<Point | null>('drawn'),
  /** Takes a picture of the page as it is now, for the next start. */
  keep: (page: FirstPage) => invoke<void>('keep', { page }),
  /** The first page would look different now, so that picture is wrong. */
  outdated: () => invoke<void>('outdated'),
}
/** New versions of the app. Only its window can get them. */
export const updates = {
  able: native && !demo,
  state: () => invoke<AppNews>('update_state'),
  look: () => invoke<AppNews>('update_look'),
  load: () => invoke<AppNews>('update_load'),
  /** Does not come back when it works: the app opens again. */
  place: () => invoke<AppNews>('update_place'),
}

/** The icon beside the clock. It belongs to the window of the app. */
export const trays = {
  able: native && !demo,
  tell: (news: Partial<TrayNews>) => invoke<void>('tray_tell', { news }),
  end: () => invoke<void>('tray_end'),
}

async function desktop(message: Request | Ask) {
  try {
    return await invoke<Reply | AskReply>('request', { message })
  } catch (e) {
    throw new MessageError(fromCode(e instanceof Error ? e.message : String(e)))
  }
}
async function web(message: Request | Ask): Promise<Reply | AskReply> {
  const response = projectHost
    ? await projectHost.request(message)
    : await fetch('/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(message),
      })
  if (!response.ok) throw new AppError('webSessionExpired')
  return response.json()
}

export async function rpc(message: Request): Promise<Snapshot> {
  if (demo) {
    await sample.pretend(message)
    return sample.simulate(message)
  }
  const result = native ? await desktop(message) : await web(message)
  if (!result.ok) throw new MessageError(result.message ?? result.error)
  return result.data as Snapshot
}

/** An older service can not be told which project is on the screen. */
let tellsOpen = true
/**
 * The state after `seen`, or nothing when that is still the state. `open` is the project on the
 * screen: what somebody changes in its files is in one of the next answers.
 */
export async function news(
  seen: string | undefined,
  open: string | undefined,
): Promise<Snapshot | undefined> {
  if (demo || !seen) return rpc({ op: 'list' })
  const ask = (open?: string) => rpc({ op: 'list', seen, open }) as Promise<Snapshot | Unchanged>
  const data = await (open && tellsOpen
    ? ask(open).catch(async () => {
        const data = await ask()
        tellsOpen = false
        return data
      })
    : ask())
  return 'unchanged' in data ? undefined : data
}

/** What runs now, also in the background. Nothing when there is no answer. */
export async function progress(): Promise<Progress[] | undefined> {
  if (demo) return [...sample.pretended(), ...sample.sampleTests()]
  const result = native ? await desktop({ op: 'progress' }) : await web({ op: 'progress' })
  // After an update the service can be older than this page.
  return result.ok && Array.isArray(result.data) ? (result.data as Progress[]) : undefined
}

/** A question that needs an answer of its own, not the snapshot. */
export const teamRequest = <T extends import('@fledgent/contracts').TeamReply>(
  q: import('@fledgent/contracts').TeamAsk,
) => ask<T>(q)

async function ask<T extends AskReply['data']>(message: Ask): Promise<T> {
  const result = native ? await desktop(message) : await web(message)
  if (!result.ok) throw new MessageError(result.message ?? result.error)
  return result.data as T
}

/**
 * What all local agents used and what their plans still allow. `live` first asks the clients for
 * their limits, unless that was only minutes ago. It takes seconds.
 */
export const usage = async (live = false): Promise<Usage> =>
  demo ? sample.sampleUsage(live) : ask<Usage>({ op: 'usage', live })

/** How far the tests of new skills are. Asked every second while they run. */
export const evaluation = async (id: string): Promise<Evaluations> =>
  demo ? sample.sampleEvaluation(id) : ask<Evaluations>({ op: 'evaluation', id })

/** What runs in the folder of an agent right now. */
export const live = async (id: string): Promise<Live> =>
  demo ? sample.sampleLive(id) : ask<Live>({ op: 'live', id })
/** More about that, and how something in it is ended. */
const looks = {
  /** What the logs of these sessions say. */
  work: (id: string, sessions: LiveOf[]) => ask<LiveWorks>({ op: 'liveWork', id, sessions }),
  /** What the first of the sessions has changed in a file. */
  file: (id: string, sessions: LiveOf[], path: string) =>
    ask<LiveChanged>({ op: 'liveFile', id, sessions, path }),
  usual: (id: string) => ask<LiveUsual>({ op: 'liveUsual', id }),
  endTask: (id: string, session: string, task: string) =>
    ask<null>({ op: 'liveEndTask', id, session, task }),
  endProgram: (id: string, pid: number, since: number) =>
    ask<null>({ op: 'liveEndProgram', id, pid, since }),
  endSession: (id: string, client: Client, key: string) =>
    ask<null>({ op: 'liveEndSession', id, client, key }),
  /** The containers of the project. `search` also finds those that one of its sessions has started. */
  containers: (id: string, search?: boolean) =>
    ask<LiveContainers>({ op: 'liveContainers', id, search }),
  container: (id: string, container: string, how: 'start' | 'stop') =>
    ask<null>({ op: 'liveContainer', id, container, how }),
  containerLog: (id: string, container: string, from: number) =>
    ask<LiveContainerLog>({ op: 'liveContainerLog', id, container, from }),
  /** The CI runs of the project. Only the Running page asks for them, because this can ask GitHub. */
  builds: (id: string) => ask<LiveBuilds>({ op: 'liveBuilds', id }),
  /** The jobs of one of them. */
  build: (id: string, build: string) => ask<LiveJobs>({ op: 'liveBuild', id, build }),
  /** What is changed and committed in the folders of the project. Sessions run in those that are `busy`. */
  source: (id: string, sessions: { client: Client; key: string; tree?: string }[]) =>
    ask<LiveSource>({ op: 'liveSource', id, sessions }),
  commit: (id: string, tree: string, commit: string) =>
    ask<LiveCommitted>({ op: 'liveCommit', id, tree, commit }),
  /** What is changed in a file since the last commit, or in one commit. */
  diff: (id: string, about: { tree: string; path: string; from?: string; commit?: string }) =>
    ask<LiveDiff>({ op: 'liveDiff', id, ...about }),
  /** Gives the answers of the user to what the session in a terminal asks. */
  answer: (id: string, terminal: string, question: string, answers: LiveAnswer[]) =>
    ask<null>({ op: 'liveAnswer', id, terminal, ask: question, answers }),
  /** Opens what answers at a port in the browser of the user. */
  show: (id: string, port: number) => ask<null>({ op: 'liveShow', id, port }),
  /** The address of the same thing for a frame in the app. */
  page: async (id: string, port: number): Promise<{ url: string; page?: string }> => ({
    url: await ask<string>({ op: 'livePage', id, port }),
  }),
}
export let running: typeof looks = looks

/** The files that each client reads by itself when it starts in the folder of an agent. */
export const profileReview = (id: string, client: Client) =>
  ask<ProfileReview>({ op: 'profileReview', id, client })
export const guides = async (id: string, project?: boolean): Promise<Guides> =>
  demo
    ? {
        ...sample.sampleGuides(id),
        book: project
          ? {
              gaps: sample.sampleSync(id).gaps,
              history: sample.sampleHistory(id),
              common: sample.sampleCommon(id),
              additions: {},
            }
          : undefined,
      }
    : ask<Guides>({ op: 'guides', id, project })

type Act<W> = W extends { act: 'plan' } ? never : W extends unknown ? Omit<W, 'op' | 'id'> : never
/** What can be done with the files of a project. Nothing means to look at them. */
export type FilesAct = Act<WrittenAsk>
/** The files of a project, and what somebody has to look at. */
export const written = async (id: string, act: FilesAct = {}): Promise<WrittenFiles> =>
  demo ? sample.sampleWritten(id, act) : ask<WrittenFiles>({ op: 'written', id, ...act })
/** What a move to another place would do. */
export const planFiles = async (id: string, to: FilePlace): Promise<FilePlan> =>
  demo ? sample.sampleFilePlan(id, to) : ask<FilePlan>({ op: 'written', id, act: 'plan', to })
/** What counts before the files of a project get their place. */
export const filesBefore = async (of: { id: string } | { root: string }): Promise<FilesLook> =>
  demo ? sample.sampleFilesLook(of) : ask<FilesLook>({ op: 'setupFiles', ...of })

/** What the clients on this computer do not have in common in a project. */
export const syncLook = async (id: string): Promise<SyncLook> =>
  demo ? sample.sampleSync(id) : ask<SyncLook>({ op: 'syncLook', id })

/** Folders in which clients have worked, and that are no project yet. */
export const setupFound = async (): Promise<FoundFolder[]> =>
  demo ? sample.sampleFound() : ask<FoundFolder[]>({ op: 'setupFound' })
/** What the clients know about such a folder. Nothing of it is saved. */
export const setupLook = async (root: string): Promise<FolderLook> =>
  demo ? sample.sampleLook(root) : ask<FolderLook>({ op: 'setupLook', root })

/** Documents of the project that it could learn from, and does not yet. */
export const nearby = async (id: string): Promise<Nearby[]> =>
  demo ? sample.sampleNearby(id) : ask<Nearby[]>({ op: 'nearby', id })

/**
 * A browser opens six connections to one server, and a read that waits takes one of them. With
 * many terminals side by side, the later ones ask again and again instead.
 */
const patient = 3
let waiting = 0
async function read(id: string, from: number): Promise<TerminalPart> {
  const op = 'terminalRead'
  if (native || waiting < patient)
    try {
      waiting++
      return await ask<TerminalPart>({ op, id, from })
    } finally {
      waiting--
    }
  for (;;) {
    const part = await ask<TerminalPart>({ op, id, from, now: true })
    if (part.to > from || part.ended) return part
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}
type About<K extends TerminalAsk['op']> = Omit<Extract<TerminalAsk, { op: K }>, 'op'>
/** What a new project and the apps can count on: clients, programs and places. */
export const machineInfo = async (): Promise<Machine> =>
  demo ? sample.sampleMachine(sample.simulate({ op: 'list' }).agents) : ask({ op: 'machine' })

/** Whether somebody is signed in to an installed client. The client itself says so. */
export const isSignedIn = async (client: Client): Promise<boolean> =>
  demo ? sample.sampleSignedIn(client) : ask<boolean>({ op: 'signedIn', client })
/** What the user writes in a terminal of their own to sign in with it. */
export const signInLine = async (client: Client, service: string): Promise<string> =>
  demo ? sample.sampleSignInLine(client, service) : ask<string>({ op: 'signInLine', client, service })

/** Both lists are asked for all the time, so only what is new in them comes over. */
const mine = new Latest<AgentTerminal, TerminalNews>(
  (since) => ask<TerminalNews>({ op: 'terminalList', since }),
  (x) => x.id,
)
const others = new Latest<ElsewhereSession>(
  (since) => ask<ListNews<ElsewhereSession>>({ op: 'terminalElsewhere', since }),
  (x) => x.client + ':' + x.key,
)

export const runModels = async (client: Client): Promise<RunModel[]> =>
  demo ? [] : ask({ op: 'terminalModels', client })

/** The terminals in the app. `read` waits until there is something after `from`. */
const terminals = {
  /** The agents of all projects. */
  list: (receive?: (chats: ChatActivity[]) => void) => mine.next((news) => receive?.(news.chats ?? [])),
  /** Runs an agent, and resolves with the ID of its terminal. */
  start: (what: About<'terminalStart'>) => ask<string>({ op: 'terminalStart', ...what }),
  /** Installs a client, or lets the user sign in with it, and resolves with the ID of its terminal. */
  get: (what: About<'terminalGet'>) => ask<string>({ op: 'terminalGet', ...what }),
  /** The terminals of a project that the user works in themselves, and what can be started in one. */
  shells: (agent: string) => ask<OpenShell[]>({ op: 'terminalShells', agent }),
  shellKinds: () => ask<Shell[]>({ op: 'terminalShellKinds' }),
  startShell: (what: About<'terminalShellStart'>) => ask<string>({ op: 'terminalShellStart', ...what }),
  /** Takes it off the list, and ends what still runs in it. */
  close: (id: string) => ask<null>({ op: 'terminalClose', id }),
  read,
  write: (id: string, text: string) => ask<null>({ op: 'terminalWrite', id, text }),
  resize: (id: string, size: TerminalSize) => ask<null>({ op: 'terminalSize', id, ...size }),
  stop: (id: string) => ask<null>({ op: 'terminalStop', id }),
  /** What a session or a part of its work says or writes. */
  view: (what: About<'terminalView'>) => ask<TerminalPage>({ op: 'terminalView', ...what }),
  compacts: (sessions: About<'terminalCompacts'>['sessions']) =>
    ask<CompactPage[]>({ op: 'terminalCompacts', sessions }),
  /** Looks for words in it, or in all conversations of this computer, one part after the other. */
  find: (what: About<'terminalFind'>) => ask<Matches>({ op: 'terminalFind', ...what }),
  search: (what: About<'terminalSearch'>) => ask<SearchPage>({ op: 'terminalSearch', ...what }),
  /** The sessions that run in other windows. */
  outside: () => others.next(),
  /** Goes on with any session in the app. Resolves with null while it waits for its work. */
  move: (what: About<'terminalMove'>) => ask<string | null>({ op: 'terminalMove', ...what }),
  stay: (client: Client, key: string) => ask<null>({ op: 'terminalStay', client, key }),
}
export let terminal: typeof terminals = terminals

/** What the sessions of all agents take on the disk. */
const stored = {
  totals: () => ask<StorageTotals>({ op: 'storageTotals' }),
  parts: () => ask<StorageParts>({ op: 'storageParts' }),
  sessions: (q: SessionQuery) => ask<StoredPage>({ op: 'storageSessions', ...q }),
  ids: (q: SessionFilter) => ask<StoredIds>({ op: 'storageIds', ...q }),
  team: (agent: string, each: number) => ask<TeamSessions>({ op: 'storageTeam', agent, each }),
}
export let storage: typeof stored = stored

/** What all agents remember. With `rev` the answer is null as long as everything is as it was. */
const memories = {
  home: (rev?: string) => ask<MemoryHome | null>({ op: 'memoryHome', rev }),
  /** Everything in one place. Without one, what all of them have. */
  place: (place?: string, rev?: string) => ask<MemoryPage | null>({ op: 'memoryPlace', place, rev }),
  find: (q: { text: string; count: number; place?: string }) =>
    ask<MemoryHits>({ op: 'memoryFind', ...q }),
  read: (item: string) => ask<MemoryFull>({ op: 'memoryRead', item }),
  /** How sessions use the memories of one place, or those of all. */
  uses: (place?: string, rev?: string) => ask<MemoryUses | null>({ op: 'memoryUses', place, rev }),
  /** What can be better in one place, or in all of them. */
  tidy: (place?: string, rev?: string) => ask<MemoryTidy | null>({ op: 'memoryTidy', place, rev }),
  /** The session that a memory comes from. */
  session: (client: Client, key: string) =>
    ask<StoredSession | null>({ op: 'memorySession', client, key }),
}
export let memory: typeof memories = memories

type Side = Extract<MessageAsk, { op: 'messagePlace' }>['side']
/** What sessions write to each other. Without `messages` in the answer nothing is new. */
const sent = {
  list: (q: { agent?: string; seen?: number; before?: number }) =>
    ask<MessageLook>({ op: 'messageList', ...q }),
  text: (id: string) => ask<string>({ op: 'messageText', id }),
  /** Where it is in the conversation of the session that sent it, or of the one that got it. */
  place: (id: string, side: Side) => ask<MessagePlace>({ op: 'messagePlace', id, side }),
  allow: (id: string) => ask<null>({ op: 'messageAllow', id }),
  drop: (id: string) => ask<null>({ op: 'messageDrop', id }),
  again: (id: string, restart?: string) =>
    ask<{ terminal: string }>({ op: 'messageAgain', id, restart }),
}
export let letters: typeof sent = sent

type Find<K extends FindAsk['op']> = Omit<Extract<FindAsk, { op: K }>, 'op'>
/** The search of the app. Without a `project`, files are looked for in all of them. */
const finds = {
  /** Which of these names fit, the best first. Only the page knows them in the language of the user. */
  names: (q: Find<'findNames'>) =>
    ask<FoundName[]>({ op: 'findNames', ...q }).catch(() => namesWith(q.text, q.names, q.count)),
  running: (q: Find<'findRunning'>) => ask<number[]>({ op: 'findRunning', ...q }),
  files: (q: Find<'findFiles'>) => ask<FoundFiles>({ op: 'findFiles', ...q }),
  /** Files that have the words in their text, with the best lines of each. */
  lines: (q: Find<'findLines'>) => ask<FoundLines>({ op: 'findLines', ...q }),
}
export let finder: typeof finds = finds

export const workFiles = {
  exclusion: (project: { root: string } | { id: string }) =>
    ask<import('@fledgent/contracts').TaskExclusion>({ op: 'setupTaskExclusion', ...project }),
  read: (id: string, area: 'tasks' | 'handoffs' | 'settings', since?: string) =>
    ask<import('@fledgent/contracts').WorkFolder>({ op: 'filesWorkspace', id, area, since }),
  configure: (id: string, location: import('@fledgent/contracts').TaskLocation) =>
    ask<null>({ op: 'filesTaskSettings', id, ...location }),
  write: (
    id: string,
    area: 'tasks' | 'handoffs',
    path: string,
    file: import('@fledgent/contracts').WorkFile,
  ) => ask<string>({ op: 'filesWriteNote', id, area, path, ...file }),
  addImage: (id: string, path: string, name: string, data: string) =>
    ask<null>({ op: 'filesAddImage', id, path, name, data }),
  /** The deleted image as a data URL. Nothing while a task still shows it. */
  removeImage: (id: string, path: string, name: string) =>
    ask<string | null>({ op: 'filesRemoveImage', id, path, name }),
  /** To the trash, with the images that only this task shows. */
  removeTask: (id: string, path: string, name: string, revision: string) =>
    ask<null>({ op: 'filesRemoveTask', id, path, name, revision }),
  /** As a data URL. */
  image: (id: string, src: string) => ask<string>({ op: 'filesImage', id, src }),
}
const projectFiles = {
  status: (id: string) => ask<import('@fledgent/contracts').FileMarks>({ op: 'filesStatus', id }),
  manage: (
    id: string,
    action: import('@fledgent/contracts').FileAction,
    path: string,
    target?: string,
  ) => ask<string>({ op: 'filesManage', id, action, path, target }),
  list: (id: string, path: string, from = 0, around?: string, fresh?: boolean) =>
    ask<FolderPage>({ op: 'filesList', id, path, from, around, fresh }),
  open: (id: string, path: string) => ask<ProjectFile>({ op: 'filesOpen', id, path }),
  changes: (id: string, items: { path: string; stamp: string }[]) =>
    ask<string[]>({ op: 'filesChanges', id, items }),
  lines: (id: string, path: string, stamp: string, from?: number, line?: number) =>
    ask<FileLines>({ op: 'filesLines', id, path, stamp, from, line }),
  save: (id: string, path: string, revision: string, text: string) =>
    ask<FileVersion>({ op: 'filesSave', id, path, revision, text }),
}
export let files: typeof projectFiles = projectFiles

/** The skill market. The sample has a list of its own and never uses the network. */
export const market = async (question: Extract<MarketAsk, { op: 'market' }>): Promise<Market> =>
  demo ? sample.sampleMarket(question) : ask<Market>(question)
export const marketNotes = async (picks: MarketPick[]): Promise<MarketNote[]> =>
  demo ? sample.sampleNotes(picks) : ask<MarketNote[]>({ op: 'marketNotes', picks })
export const marketSkill = async (from: SkillSource, agent?: string): Promise<MarketDetail> =>
  demo ? sample.sampleDetail(from) : ask<MarketDetail>({ op: 'marketSkill', from, agent })

/** What an agent has made. Only a question to show it starts a server for it. */
const results = {
  /** With `session` only what this one has made and changed. */
  list: (id: string, session?: ResultSession) => ask<Results>({ op: 'previewList', id, session }),
  read: (id: string, path: string) => ask<ResultText>({ op: 'previewRead', id, path }),
  /** The address of a result. The sample has the page itself instead. */
  open: async (
    id: string,
    path: string,
    locale?: string,
    generated?: ResultSession,
    /** The page also tells where somebody points in it, see `features/work/views/useFrame.ts`. */
    work?: boolean,
  ): Promise<{ url: string; page?: string }> =>
    projectHost
      ? projectHost.preview(path, (file) => ask<ResultText>({ op: 'previewRead', id, path: file }))
      : {
          url: await ask<string>({ op: 'previewOpen', id, path, locale, generated, work }),
        },
  /** The address of a small picture, or null when there is nothing to draw. */
  still: async (id: string, path: string): Promise<{ url: string | null; page?: string }> => ({
    url: await ask<string | null>({ op: 'previewStill', id, path }),
  }),
  run: (id: string, install: boolean) => ask<null>({ op: 'previewRun', id, install }),
  stop: (id: string) => ask<null>({ op: 'previewStop', id }),
  show: (
    id: string,
    path: string,
    where: 'browser' | 'folder' | 'program',
    locale?: string,
    generated?: ResultSession,
  ) => ask<null>({ op: 'previewShow', id, path, where, locale, generated }),
}
export let preview: typeof results = results

/** What somebody works on one by one in a project, with its versions. */
const works = {
  look: (id: string, kind: WorkKind) => ask<WorkList>({ op: 'workLook', id, kind }),
  approve: (id: string, r: Omit<Extract<WorkAsk, { op: 'workApprove' }>, 'op' | 'id'>) =>
    ask<WorkItem>({ op: 'workApprove', id, ...r }),
  /** Puts the file as it was for a message beside it. The answer is its path. */
  back: (id: string, key: string) => ask<string>({ op: 'workBack', id, key }),
}
export let work: typeof works = works
