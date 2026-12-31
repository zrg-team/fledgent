import { z } from 'zod'
import { Client } from './clients'
import type { LiveSession } from './live'
import type { TerminalLook } from './terminal'
import type { Text } from '@fledgent/i18n'

/** `claude/<project folder>/<session>`, `codex/<thread>` or `opencode/<session>`. */
const session = z.string().min(3).max(500)
const when = z.number().int().nonnegative()

/** Which sessions of this computer. An empty one means all. */
const which = {
  /** The project, or else the folder that stands for it. */
  agent: z.string().max(100).optional(),
  folder: z.string().max(1000).optional(),
  client: Client.optional(),
  /** Last used before this moment. */
  before: when.optional(),
  /** Last used at this moment or later. */
  after: when.optional(),
  text: z.string().max(200).optional(),
  packed: z.boolean().optional(),
  /** Leaves out what a client made for itself, such as an automatic review. */
  own: z.boolean().optional(),
}
export const StorageAsk = z.discriminatedUnion('op', [
  /** Counts and sizes of all sessions. */
  z.object({ op: z.literal('storageTotals') }).strict(),
  /** What the clients keep besides their sessions. This looks at every file, so it takes a second. */
  z.object({ op: z.literal('storageParts') }).strict(),
  z
    .object({
      op: z.literal('storageSessions'),
      ...which,
      /** Only those in which this member of a team works or has worked. `main` means nobody of the team. */
      member: z.string().min(1).max(100).optional(),
      sort: z.enum(['size', 'new', 'old']).optional(),
      from: z.number().int().nonnegative().optional(),
      count: z.number().int().min(1).max(500),
    })
    .strict(),
  /** The newest sessions of each member of a team, without those that the app has in its own list. */
  z
    .object({
      op: z.literal('storageTeam'),
      agent: z.string().min(1).max(100),
      each: z.number().int().min(1).max(50),
    })
    .strict(),
  /** Only the IDs, to change all sessions that match. */
  z.object({ op: z.literal('storageIds'), ...which }).strict(),
])
export type StorageAsk = z.infer<typeof StorageAsk>
type Asked<K extends StorageAsk['op']> = Omit<Extract<StorageAsk, { op: K }>, 'op'>
export type SessionQuery = Asked<'storageSessions'>
export type SessionFilter = Asked<'storageIds'>

/** The parts of a client that can hold something that nobody needs any more. */
export const FreeParts = z.enum(['programs', 'temp', 'cache', 'left'])
export type FreePart = z.infer<typeof FreeParts>
export const storageRequests = [
  z
    .object({
      op: z.literal('storageChange'),
      /** `pack` makes sessions smaller, and `unpack` puts them back. `remove` is for good. */
      act: z.enum(['pack', 'unpack', 'remove']),
      ids: z.array(session).min(1).max(100000),
    })
    .strict(),
  z
    .object({
      op: z.literal('storageClean'),
      parts: z.array(z.object({ client: Client, id: FreeParts }).strict()).max(20),
      /** Compresses the sessions that were last used before this moment. */
      pack: when.optional(),
    })
    .strict(),
] as const

/** The sessions of one day in one project. */
export type StorageRow = {
  /** The local day when they were last used. */
  day: string
  client: Client
  agent?: string
  folder?: string
  helper: boolean
  sessions: number
  agents: number
  bytes: number
  used: number
  packed: number
  /** What compressing has saved. */
  saved: number
  /** How many can be compressed, and their size. */
  packs: number
  packBytes: number
}
export type StorageTotals = { at: number; rows: StorageRow[] }

/** One conversation with an agent, and the room that it takes. */
export type StoredSession = {
  /** The member of the team that works in it. */
  member?: string
  memberName?: string
  id: string
  client: Client
  /** The client's own ID, which its resume command takes. */
  key: string
  title: string | null
  /** The last thing the user asked for. */
  prompt: string | null
  /** The folder where it has to go on. */
  dir: string | null
  agent: string | null
  folder: string | null
  branch: string | null
  started: number | null
  used: number
  bytes: number
  /** The size before it was compressed. */
  full: number
  /** Sub-agents that worked for it. */
  agents: number
  /** A client made it for itself. */
  helper: boolean
  packed: boolean
  packs: boolean
  /** It runs now. `terminal` is the one of the app that shows it. */
  runs?: { terminal?: string }
}
export type StoredPage = { total: number; bytes: number; list: StoredSession[] }
/** `total` also counts those that are not in `list`. */
export type TeamSessions = Record<string, { total: number; list: StoredSession[] }>
export type StoredIds = {
  ids: string[]
  bytes: number
  packs: number
  packBytes: number
  packed: number
}

export type StoragePart = {
  client: Client
  id: z.infer<typeof FreeParts> | 'plugins' | 'pictures' | 'database' | 'undo' | 'other'
  bytes: number
  files: number
  /** How much of it can go without a loss. */
  free: number
  dirs: string[]
}
export type StorageParts = {
  at: number
  /** Room on the disk that holds these folders. */
  free: number | null
  total: number | null
  parts: StoragePart[]
}
/** How a change went. `freed` is negative when sessions were put back. */
export type StorageDone = {
  done: number
  freed: number
  /** Runs, was used just now, or is not there any more. */
  skipped: number
  failed: number
}

/** A session that runs in a window outside the app. */
export type ElsewhereSession = Pick<
  LiveSession,
  'client' | 'name' | 'title' | 'prompt' | 'state' | 'since' | 'started'
> & {
  key: string
  dir: string
  /** The project of its folder. Moving it adds the project when there is none. */
  agent?: string
  /** `terminal` can be closed there. An `app` keeps its session, and a copy goes on here. */
  host: 'terminal' | 'app'
  /** The program that shows it, such as an editor. */
  app: string | null
  /** The terminal of the app in which a copy of it goes on. */
  copy?: string
  /** What it does and runs. Absent until its folder was looked at. */
  look?: TerminalLook
  /** It comes over when it has finished what it does now. */
  waits?: boolean
  /** Why it did not come over after that. */
  problem?: Text
}
