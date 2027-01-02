import type {
  Client,
  ElsewhereSession,
  MemoryDone,
  Price,
  Request,
  Skill,
  Snapshot,
  StoredSession,
  View,
} from '@fledgent/contracts'
import type { AppSetup } from '../services/host'
import type { Text } from '@fledgent/i18n'
import type { Notices } from '../features/notices/useNotices'
import type { Outside } from '../features/terminals/useOutside'
import type { Terminals } from '../features/terminals/useTerminals'
import type { Reading } from './useAutoScan'

/** The main menu. These pages are about the whole app, or everything on this computer. */
export const mainPages = [
  'projects',
  'terminals',
  'machineMemory',
  'apps',
  'machineProductivity',
  'machineCosts',
  'machineStorage',
  'appSettings',
] as const
export type MainPage = (typeof mainPages)[number]
/** The pages of one agent. */
export type AgentPage =
  | 'home'
  | 'agentTerminals'
  | 'running'
  | 'tasks'
  | 'team'
  | 'results'
  | 'files'
  | 'memory'
  | 'inbox'
  | 'studio'
  | 'documents'
  | 'library'
  | 'grown'
  | 'features'
  | 'free'
  | 'messages'
  | 'skills'
  | 'instructions'
  | 'mcp'
  | 'agentApps'
  | 'productivity'
  | 'costs'
  | 'storage'
  | 'log'
  | 'settings'
  // Only some types of projects have these, see `modes.ts`.
  | 'artboard'
  | 'gallery'
  | 'screening'
  | 'shots'
  | 'draft'
  | 'changes'
export type Page = MainPage | AgentPage
export const isMain = (page: Page): page is MainPage => mainPages.some((x) => x === page)

/** What a click on a learning button led to. Shown in a dialog, also when nothing was found. */
export type Outcome = {
  /** The agent it was for. The user can have switched since. */
  id: string
  from: 'sessions' | 'documents'
  topic?: string
}

/** A change of what the agents remember, or a decision about what could be better. */
export type MemoryRequest = Extract<
  Request,
  {
    op:
      | 'memorySave'
      | 'memoryRemove'
      | 'memoryRestore'
      | 'memorySwitch'
      | 'memoryApply'
      | 'memoryLeave'
      | 'memoryAuto'
      | 'memoryStop'
      | 'syncShare'
  }
>

type OmitRef<T> = T extends { id: string } ? Omit<T, 'id' | 'version'> : never
/** A request for the current agent. The controller adds its id and version. */
export type Op = OmitRef<Request>

/** What every page receives, also while there is no agent. */
export type AppCtx = {
  db: Snapshot
  /** The date. A page that stays open over midnight is drawn again, because it says "today". */
  today: string
  /** Reads the usage of all agents again. `live` also asks the clients for their plan limits. */
  rescanCosts: (live: boolean) => Promise<boolean>
  /** Sets the price of a model for the whole computer. `remove` goes back to the list price. */
  setPrice: (rate: Price, remove?: boolean) => Promise<boolean>
  /** A scan or an engine run is in progress. Only another one has to wait. */
  working: boolean
  /** Which long request that is. */
  doing?: Request['op']
  /** What the app reads by itself just now. Nothing has to wait for it. */
  reading?: Reading
  /** Tells that the sessions of the open agent have news. They are read soon after. */
  readAgain: () => void
  /** The sessions of the open agent are being read for the first time. */
  firstRead: boolean
  /** `tab` opens one part of a page that has several. */
  go: (page: Page, tab?: string) => void
  tab: string
  /** The app example selected before reconnecting. Cleared on navigation. */
  appExample?: string
  appClientReady?: boolean
  /** Sends a request of any kind. The answer says whether it worked. */
  submit: (r: Request) => Promise<boolean>
  /** Makes a project and stays on the page. Throws what went wrong. */
  addProject: (r: Extract<Request, { op: 'create' }>) => Promise<View>
  /** Takes a project out of the app. Its folder stays. The answer says whether it worked. */
  removeProject: (a: View) => Promise<boolean>
  /** Sets up an app, which can go on after the page is left. Resolves with the problem, or ''. */
  setUp: (r: Extract<Request, { op: 'useApp' }>) => Promise<Text>
  /**
   * Changes what the agents remember, and offers to take it back. Throws what went wrong. `quiet` leaves
   * out the message, for one of several changes.
   */
  remember: (r: MemoryRequest, quiet?: boolean) => Promise<MemoryDone>
  /** Has a client compare memories, which can take minutes. Resolves with the problem, or ''. */
  compare: (r: Extract<Request, { op: 'memoryLook' }>) => Promise<Text>
  /** What went wrong with the last request, or an empty text. */
  error: Text
  /** Gets the latest data now instead of at the next regular update. */
  refresh: () => void
  copy: (text: string) => void
  /** A short-lived, dismissible notice, optionally with an Undo action. */
  flash: Notices['flash']
  /** Shows what went wrong with something that the page did itself. */
  fail: (error: unknown) => void
  cli: string
  /** The agents that run in the app. */
  terminals: Terminals
  /** The sessions in other windows, and the way to bring any session into the app. */
  outside: Outside
  /** Asks what is needed to start an agent. Without `id` the user chooses the project. */
  run: (id?: string, client?: Client) => void
  /**
   * Shows a session, also one that has just begun: on the tab of the project that is open, or else on
   * the page for all. With `task`, that part of its work is shown.
   */
  openTerminal: (id: string, task?: string) => void
  /** Shows a session of another window, and leaves it there. */
  lookAt: (x: ElsewhereSession) => void
  /** Shows a session that has ended: in its project, or else on the page for all. */
  openStored: (session: StoredSession, agent: string | null) => void
  editIcon: (id: string) => void
  /** Opens a project on the page that its type begins with. */
  openProject: (agent: string) => void
  openTasks: (agent: string, tab: string) => void
  /** Leads to where the first client of this computer is installed. */
  installClient: (returnTo?: AppSetup) => void
  /** Goes on with the setup of a project that was left for later. */
  finishSetup: (agent: string) => void
  /** Shows what an agent has made. */
  openResults: (agent: string) => void
  /** Shows what the sessions of a project have written to each other. */
  openMessages: (agent: string) => void
  /** Shows what the agents remember about a project. */
  openMemory: (agent: string) => void
}

/** What the pages of an agent receive. */
export type Ctx = AppCtx & {
  a: View
  /** Asks an enabled server for its tools. Resolves with the problem, or an empty text. */
  askTools: (key: string) => Promise<Text>
  send: (r: Op) => Promise<boolean>
  client: Client
  choose: (c: Client) => void
  openSkill: (s: Skill) => void
  openGrown: (s: Skill) => void
  /** The skill that the opened page shows first. */
  focusSkill?: string
}
