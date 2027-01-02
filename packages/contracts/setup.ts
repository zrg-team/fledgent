import { z } from 'zod'
import { clients, Client } from './clients'
import { Instructions, type Guides } from './guides'
import { SyncPick, SyncRule, type SyncLook } from './sync'

const many = 2000
const gap = z.string().regex(/^[0-9a-f]{16}$/)

/**
 * Everything that the user has chosen while a project was added, in one request. What is not named
 * stays as it is.
 */
export const SetUp = {
  /** Those who start with what the project knows. */
  clients: z.array(Client).min(1).max(clients.length),
  /** The mismatches for which the user has chosen a side, and those that stay as they are. */
  picks: z.array(SyncPick).max(many).optional(),
  left: z.array(gap).max(many).optional(),
  /** Settles everything else that is safe, and by this rule what nothing shows. */
  rest: SyncRule.optional(),
  /** One memory for all clients, and the rule also settles what differs later. */
  alike: z.boolean().optional(),
  /** Its memories are put in order without a question, in this language. */
  tidy: z
    .object({ client: Client.optional(), language: z.string().min(1).max(40) })
    .strict()
    .optional(),
  /** It learns from its sessions. */
  sessions: z.boolean().optional(),
  /** The two features that make requests smaller. */
  freehand: z.boolean().optional(),
  onDemand: z.boolean().optional(),
  /** Its sessions can send each other messages. */
  messages: z.boolean().optional(),
  instructions: Instructions.optional(),
}

/** A folder on this computer in which clients have worked, and that is no project yet. */
export type FoundFolder = {
  path: string
  name: string
  /** Whoever has worked there most comes first. */
  clients: Client[]
  sessions: number
  /** When it was used last. */
  used: number
  memories: number
}
/** What is known about a folder before it is a project. Nothing of it is saved. */
export type FolderLook = {
  root: string
  name: string
  /** The project that has this folder, is in it, or has it inside. Then nothing else is looked at. */
  agent?: string
  found: FoundFolder
  /** The place with its memories, when it has some, and how many each client has. */
  place?: string
  memories: Partial<Record<Client, number>>
  guides: Pick<Guides['files'][number], 'label' | 'clients' | 'scope'>[]
  sync: SyncLook
}
/** `computer` and `team`: the rule counts for more than this project, so the user has to agree. */
export type ControlState = 'ignored' | 'ready' | 'computer' | 'team' | 'followed' | 'missing' | 'refused'
/** What each source control system around a project says about `.tasks/`. `file` gets the rule. */
export type TaskExclusion = { name: string; title: string; state: ControlState; file?: string }[]
/**
 * What counts before the files of a project get their place. `brings` has the files that somebody
 * else has shared with the folder.
 */
export type FilesLook = {
  controls: TaskExclusion
  brings?: { files: { file: string; text: string }[]; rules: number; skills: number }
}
export type SetupAsk =
  | { op: 'setupFound' }
  | { op: 'setupLook'; root: string }
  | ({ op: 'setupTaskExclusion' } & ({ root: string } | { id: string }))
  | ({ op: 'setupFiles' } & ({ root: string } | { id: string }))
