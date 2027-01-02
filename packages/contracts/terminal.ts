import { z } from 'zod'
import { Client } from './clients'
import type { LiveRun, LiveSession, LiveStep, LiveTask, PastTask } from './live'
import type { StoredSession } from './storage'

/** IDs, aliases and provider paths are passed as single arguments to the client. */
export const RunModelId = z.string().max(160).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/+@\[\]-]*$/)
export const RunOptions = z
  .object({
    model: RunModelId.optional(),
    effort: z.string().regex(/^[a-z]{1,20}$/).optional(),
  })
  .strict()
export type RunOptions = z.infer<typeof RunOptions>
export type RunModel = { model: string; efforts: string[] }

const id = z.string().regex(/^[0-9a-f]{16}$/)
const size = {
  cols: z.number().int().min(20).max(500),
  rows: z.number().int().min(4).max(200),
}
export const TerminalSize = z.object(size)
export type TerminalSize = z.infer<typeof TerminalSize>

/** A first task goes to the client as an argument, and Windows allows only so much of that. */
export const maxTask = 8000
/** Files that go with a first task: how many, and their size together. */
export const maxFiles = 10
export const maxFileBytes = 20e6
/** They travel as Base64, which takes four characters for three bytes. */
const encoded = (bytes: number) => Math.ceil(bytes / 3) * 4
const TaskFile = z
  .object({ name: z.string().min(1).max(255), data: z.string().max(encoded(maxFileBytes)) })
  .strict()
export type TaskFile = z.infer<typeof TaskFile>
/** `last` is the most recent session in the folder. Else it is the client's own ID. */
export const Resume = z.string().regex(/^\w[\w-]{0,99}$/)

/** The `at` of an earlier answer, or 0 for the first one. */
const since = z.number().int().min(0).optional()
/** A list as it is now. Items that are not in `list` are as they were. */
export type ListNews<T> = { at: number; ids: string[]; list: T[] }

/** One notification target across all the interactive terminals of a conversation. */
export type ChatActivity = {
  agent: string
  question: string
  turn: string
  mood: 'waiting' | 'working' | 'idle' | 'failed' | 'stopped'
  /** The work that the chat is about, when it stands beside one. */
  work?: string
}
export type TerminalNews = ListNews<AgentTerminal> & { chats: ChatActivity[] }

/** What a terminal in the app is asked while its program runs. */
export const TerminalAsk = z.discriminatedUnion('op', [
  /** Everything after `from`. Waits for more when there is nothing yet, except with `now`. */
  z
    .object({
      op: z.literal('terminalRead'),
      id,
      from: z.number().int().min(0),
      now: z.boolean().optional(),
    })
    .strict(),
  z.object({ op: z.literal('terminalWrite'), id, text: z.string().min(1).max(65536) }).strict(),
  z.object({ op: z.literal('terminalSize'), id, ...size }).strict(),
  z.object({ op: z.literal('terminalStop'), id }).strict(),
  /** The terminals of all agents. With `since` only what is new after that answer. */
  z.object({ op: z.literal('terminalList'), since }).strict(),
  /** Only local model metadata, without signing in or making a model request. */
  z.object({ op: z.literal('terminalModels'), client: Client }).strict(),
  /** Runs an agent in a new terminal. */
  z
    .object({
      op: z.literal('terminalStart'),
      agent: z.string().min(1).max(100),
      client: Client,
      /** Omitted inherits project defaults. An empty selection uses the client defaults. */
      options: RunOptions.optional(),
      member: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/).optional(),
      task: z.string().trim().min(1).max(maxTask).optional(),
      files: z
        .array(TaskFile)
        .min(1)
        .max(maxFiles)
        .refine(
          (all) => all.reduce((n, f) => n + f.data.length, 0) <= encoded(maxFileBytes) + 4 * maxFiles,
        )
        .optional(),
      resume: Resume.optional(),
      size: TerminalSize.optional(),
      /** May change the instructions, MCP servers and skills of its own agent. */
      optimize: z.literal(true).optional(),
    })
    .strict(),
  /**
   * Gets a client for somebody who has none: runs the installer of its maker, or with `service` its own
   * sign in. Resolves with the ID of the terminal. The commands are in the file of the client.
   */
  z
    .object({
      op: z.literal('terminalGet'),
      client: Client,
      service: z.string().min(1).max(40).optional(),
      size: TerminalSize.optional(),
    })
    .strict(),
  /** The terminals of a project that the user works in themselves, see `OpenShell`. */
  z.object({ op: z.literal('terminalShells'), agent: z.string().min(1).max(100) }).strict(),
  /** The shells that are on this computer, the best one first. */
  z.object({ op: z.literal('terminalShellKinds') }).strict(),
  /** Opens one of them in the folder of a project. Resolves with the ID of the terminal. */
  z
    .object({
      op: z.literal('terminalShellStart'),
      folder: z.string().max(32_767).optional(),
      agent: z.string().min(1).max(100),
      shell: z.string().regex(/^[\w-]{1,100}$/),
      size: TerminalSize.optional(),
    })
    .strict(),
  /** The sessions that run in other windows. */
  z.object({ op: z.literal('terminalElsewhere'), since }).strict(),
  /**
   * What a session or one of its sub-agents says and does, or what a command in the background
   * writes. Everything after `from`, or the end of it with 0. For a run of Fledgent itself `key`
   * is its ID, and `task` one of its questions.
   */
  z
    .object({
      op: z.literal('terminalView'),
      client: Client,
      key: Resume,
      /** The project whose folder it runs in. Only a task needs it. */
      agent: z.string().min(1).max(100).optional(),
      task: z.string().min(1).max(200).optional(),
      from: z.number().int().min(0),
      /** Another part of a conversation than the end: before, after or around this place. */
      at: z
        .object({ place: z.number().int().min(0), side: z.enum(['before', 'after', 'near']) })
        .strict()
        .optional(),
    })
    .strict(),
  /** The last readable compact since each cursor, in request order. */
  z
    .object({
      op: z.literal('terminalCompacts'),
      sessions: z
        .array(z.object({ client: Client, key: Resume, from: z.number().int().nonnegative() }).strict())
        .min(1)
        .max(32),
    })
    .strict(),
  /** Find words, or browse a speaker's messages with empty text, newest first. */
  z
    .object({
      op: z.literal('terminalFind'),
      client: Client,
      key: Resume,
      task: z.string().min(1).max(200).optional(),
      text: z.string().trim().max(200),
      /** Restrict the search to messages, optionally from just one speaker. */
      role: z.enum(['messages', 'ask', 'say']).optional(),
      /** Also in what its tools were given and gave back. */
      tools: z.boolean().optional(),
    })
    .strict(),
  /**
   * The same in all conversations on this computer, newest first. One answer is about a part of
   * them, and `from` is where the next part starts.
   */
  z
    .object({
      op: z.literal('terminalSearch'),
      text: z.string().trim().min(1).max(200),
      /** Only those of one project. */
      agent: z.string().min(1).max(100).optional(),
      /** Only those of one member of its team, see `storageSessions`. */
      member: z.string().min(1).max(100).optional(),
      client: Client.optional(),
      /** Last used before this moment, and at this one or later. */
      before: z.number().int().nonnegative().optional(),
      after: z.number().int().nonnegative().optional(),
      from: z.number().int().min(0),
    })
    .strict(),
  /**
   * Goes on with a session of any window or of an earlier day in a new terminal of the app.
   * Resolves with the ID of the terminal, or with null while it waits.
   */
  z
    .object({
      op: z.literal('terminalMove'),
      options: RunOptions.optional(),
      client: Client,
      key: Resume,
      /** The project that takes it. Without one it is the one of its folder. */
      agent: z.string().min(1).max(100).optional(),
      /** A session that works right now is stopped, or comes over when it is done. */
      busy: z.enum(['stop', 'wait']).optional(),
      size: TerminalSize.optional(),
    })
    .strict(),
  /** Leaves a session where it is that was to come over later. */
  z
    .object({
      op: z.literal('terminalStay'),
      client: Client,
      key: Resume,
    })
    .strict(),
  /** Takes a terminal off the list, and ends what still runs in it. */
  z.object({ op: z.literal('terminalClose'), id }).strict(),
])
export type TerminalAsk = z.infer<typeof TerminalAsk>

/**
 * A part of the output. `from` is later than asked when the start is no longer kept. The text is
 * laid out for `size`, so it has to be shown in that size.
 */
export type TerminalPart = {
  text: string
  from: number
  to: number
  size: TerminalSize
  /** There is more output already. */
  more: boolean
  /** The program has ended, and this was the last part. */
  ended: boolean
}

/** A terminal. It stays after its program has ended, until it is closed or the next one starts. */
export type TerminalState = {
  id: string
  client: Client
  since: number
  /**
   * When the program ended. `code` is 0 when all went well. `stopped` means the user ended it.
   * `lost` means that it ended while the app was closed, for example with the computer.
   */
  ended?: { at: number; code: number; stopped?: boolean; lost?: boolean }
}

/** A shell that can be opened. Its name is that of the product. */
export type Shell = { id: string; name: string }
/** A terminal of **Files**. It is gone when its shell has ended, except when that could not even start. */
export type OpenShell = Pick<TerminalState, 'id' | 'since' | 'ended'> & {
  /** The ID of the shell. */
  shell: string
  /** The name of the shell, with a number when it is open more than once. */
  name: string
}

/** What an agent in a terminal does now, as far as its client records it. */
export type TerminalLook = Pick<
  LiveSession,
  'state' | 'since' | 'name' | 'title' | 'prompt' | 'asks' | 'doing' | 'model' | 'context' | 'window' | 'beat'
> & {
  /** The linked worktree it works in, by its branch. */
  tree?: string
  /** The last step, when nothing runs. */
  last: LiveSession['doing']
  /** Sub-agents, commands in the background and servers that run now. */
  tasks: TerminalTask[]
  /** Those that ended, newest first. */
  past: TerminalPast[]
}
/** `reads` means that what it says or writes can be shown. */
export type TerminalTask = Omit<LiveTask, 'steps' | 'output' | 'tree'> & {
  reads: boolean
  tree?: string
}
export type TerminalPast = Omit<PastTask, 'output'> & { reads: boolean }

/** A part of a conversation or of an output. */
export type TerminalPage = {
  /** Later than asked when the start is left out. */
  from: number
  /** What is written later comes after this. */
  to: number
  more: boolean
  /** The first and the last place of a conversation that it covers. It begins at 0. */
  start: number
  end: number
  /** What a command wrote. */
  text?: string
  rows: ViewRow[]
}
/** A later row with the same ID and kind takes the place of an earlier one. */
export type ViewRow = { id: string; at: number; place: number } & (
  | { kind: 'ask' | 'say'; text: string; complete?: boolean }
  /** From another session. `message` is its ID, and `from` names that session in words. */
  | { kind: 'message'; message: string; from: string; text: string }
  | {
      kind: 'step'
      act: LiveStep['act']
      label: string
      detail: string | null
      /** The tool, as its client names it. */
      tool: string
      patch?: PatchLine[]
    }
  /** What the step with the same ID gave back. `lines` counts all, also those that are left out. */
  | { kind: 'result'; text: string; failed: boolean; lines: number; patch?: PatchLine[] }
  /** From here on the client only knows a summary of what came before. */
  | { kind: 'compact'; summary?: string }
)
/** A missing conversation returns null. The cursor can advance even without a summary. */
export type CompactPage = { to: number; row?: Extract<ViewRow, { kind: 'compact' }> } | null
/** A jump target with a snippet. A blank search returns messages with no marks. */
export type Hit = {
  id: string
  place: number
  at: number
  kind: 'ask' | 'say' | 'step' | 'result' | 'message'
  text: string
  marks: [from: number, to: number][]
}
/** `count` also has those that are left out. */
export type Matches = { hits: Hit[]; count: number }
/** Without hits only its title has the words. */
export type SearchedSession = StoredSession & Matches
export type SearchPage = {
  list: SearchedSession[]
  /** How many conversations were looked through, and how many there are. */
  looked: number
  total: number
  next: number | null
}
/** A line of a changed file: its number, and its text after a plus, a minus or a space. */
export type PatchLine = [number | null, string]
/** One agent in a terminal of the app. */
export type AgentTerminal = TerminalState & {
  /** The ID of the agent in Fledgent. */
  agent: string
  member?: string
  memberName?: string
  /** Root question of a Team chat. Independently opened member sessions have none. */
  chat?: string
  /** Where it runs, when that is not the folder of the agent itself. */
  dir?: string
  /** The first line of the task it was started with. */
  task?: string
  /** It may change what its own agent has, and it keeps that when it goes on. */
  optimize?: true
  /** What the session was called when it was last seen. */
  title?: string
  /** The client's own ID of the session. With it, an ended session can go on. */
  resume?: string
  /** The session that it is a copy of. Another program still has that one open. */
  copyOf?: string
  look?: TerminalLook
  /** Fledgent itself asks the client. There is no terminal behind it, and nobody can write to it. */
  run?: LiveRun
}
