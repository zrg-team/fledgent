export * from './clients'
export * from './extras'
export * from './documents'
export * from './grow'
export * from './evaluation'
import { Client, each } from './clients'
import { Documents, documentRequests, maxKeptDrafts, type Nearby, type NearbyAsk } from './documents'
import type { Evaluations } from './evaluation'
import { Grow, growRequest, maxSkills } from './grow'
export * from './freehand'
export * from './guides'
export * from './skills'
export * from './programs'
export * from './apps'
export * from './live'
export * from './terminal'
export * from './words'
export * from './storage'
export * from './memory'
export * from './tidy'
export * from './preview'
export * from './files'
export * from './find'
export * from './review'
export * from './sync'
export * from './setup'
export * from './messages'
export * from './written'
export * from './modes'
export * from './work'
import { LocalSpec, Passcode, Protection, Price, type PresetId, type Report, type Usage } from './extras'
import { OnDemand, type RouteTool } from './freehand'
import { Instructions, type GuideAsk, type Guides } from './guides'
import type {
  Live,
  LiveAsk,
  LiveChanged,
  LiveBuilds,
  LiveContainerLog,
  LiveContainers,
  LiveJobs,
  LiveSource,
  LiveCommitted,
  LiveDiff,
  LiveUsual,
  LiveWorks,
} from './live'
import {
  ToldMemory,
  maxTold,
  memoryRequests,
  type MemoryAsk,
  type MemoryDone,
  type MemoryReply,
} from './memory'
import {
  GuideDecisions,
  SyncAuto,
  SyncLeave,
  SyncSolve,
  SyncState,
  SyncUndo,
  type SyncAsk,
  type SyncDone,
  type SyncLook,
} from './sync'
import { MessageLimit, type MessageAsk, type MessageReply } from './messages'
import {
  SetUp,
  type FilesLook,
  type FolderLook,
  type FoundFolder,
  type SetupAsk,
  type TaskExclusion,
} from './setup'
import { filePlaces, type FilePlan, type FilesBrief, type WrittenAsk, type WrittenFiles } from './written'
import type { Tidied } from './tidy'
import { projectModes } from './modes'
import { ApprovedWork, maxApproved, type WorkAsk, type WorkItem, type WorkList } from './work'
import { AppUse, appRequests, maxApps, type PartState } from './apps'
import type { PreviewAsk, Results, ResultText } from './preview'
export * from './team'
import type { FilesAsk, FileLines, FileVersion, FolderPage, ProjectFile } from './files'
import type { FindAsk, FoundFiles, FoundLines, FoundName } from './find'
import type { Machine } from './programs'
import {
  storageRequests,
  type ElsewhereSession,
  type StorageAsk,
  type StorageDone,
  type StorageParts,
  type StorageTotals,
  type StoredIds,
  type StoredPage,
} from './storage'
import {
  RunOptions,
  TerminalSize,
  type AgentTerminal,
  type TerminalNews,
  type CompactPage,
  type Matches,
  type SearchPage,
  type ListNews,
  type OpenShell,
  type RunModel,
  type Shell,
  type TerminalAsk,
  type TerminalPage,
  type TerminalPart,
  type TerminalState,
} from './terminal'
import {
  SkillTest,
  skillRequests,
  type Kit,
  type Market,
  type MarketAsk,
  type MarketDetail,
  type MarketNote,
} from './skills'
import { text } from './text'
import { z } from 'zod'
import type { Message, Text } from '@fledgent/i18n'
export const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
export const key = z.string().regex(/^[a-f0-9]{16}$/)
const id = z.string().regex(/^ra-[a-f0-9]{24}$/)
export const source = Client.or(z.literal('all'))
const note = z.object({
  id: key,
  text: z.string().max(240),
  source: z.enum(['history', 'agent', 'resource', 'import']),
  sessions: z.array(z.string()),
  resource: z.string().optional(),
  /** When the user last said it, or when it was noted. */
  at: z.number().optional(),
  /** The agent added it by itself, so it may also replace it. */
  auto: z.boolean().optional(),
  /** Since when every session starts with it. */
  since: z.number().optional(),
})
export type Note = z.infer<typeof note>
const check = z.object({
  id: key,
  command: z.string(),
  passes: z.number(),
  fails: z.number(),
  sessions: z.array(z.string()),
})
export type Check = z.infer<typeof check>
/** Different sessions a skill draft is learned from, at least. */
export const minExamples = 3
/** A draft gets no more rounds of questions than this, so every run ends by itself. */
export const maxRounds = 8
// A client that is new in Fledgent has no sessions in what was saved before.
const totals = z.object(each(() => z.number().default(0)))
export function emptyScan(): Scan {
  return {
    totals: each(() => 0),
    daily: {},
    at: 0,
    missing: [],
    skipped: 0,
    limited: 0,
    children: 0,
    candidates: [],
  }
}
const scan = z.object({
  totals,
  daily: z.record(totals),
  at: z.number(),
  missing: z.array(Client),
  skipped: z.number(),
  // Sessions that also worked in another folder. Counted, but never learned from.
  limited: z.number().default(0),
  // Logs of sub-agents, which are not sessions of their own.
  children: z.number().default(0),
  // Sessions that can teach a skill. Missing until a scan has counted them.
  examples: z.number().optional(),
  // Why the other sessions of this folder cannot. Limited ones are counted above.
  gaps: z.object({ quiet: z.number(), unproven: z.number(), unmatched: z.number() }).optional(),
  candidates: z.array(check),
  // Sparse daily counts. Older scans cannot attribute failed checks to a client.
  verification: z
    .array(
      z.object({
        client: Client,
        day: z.string(),
        clean: z.number(),
        mixed: z.number(),
        failed: z.number(),
        limited: z.number(),
        commands: z.record(z.object({ passes: z.number(), fails: z.number() })),
      }),
    )
    .optional(),
})
export type Scan = z.infer<typeof scan>
// Evidence is part of the specific version of a skill. Never recover missing
// history by rescanning a potentially different checkout.
const BuildProof = z.object({
  at: z.number(),
  inputRev: z.number(),
  appliedAt: z.number().optional(),
  appliedRev: z.number().optional(),
  processed: z.number().int().nonnegative().optional(),
  rounds: z.number().int().nonnegative().optional(),
  fileHash: z.string().optional(),
  omitted: z.array(z.string()).max(12).optional(),
  refs: z
    .array(z.object({ id: z.string(), line: z.string().max(240) }))
    .max(12)
    .optional(),
  examples: z
    .array(
      z.object({
        id: z.string(),
        client: Client,
        expected: z.string().max(128),
        before: z.number().optional(),
        after: z.number().optional(),
      }),
    )
    .max(12)
    .optional(),
  gate: z.string().optional(),
  changed: z.number().optional(),
  rejected: z.number().optional(),
})
export type BuildProof = z.infer<typeof BuildProof>
export const Skill = z.object({
  proof: BuildProof.optional(),
  name: slug,
  description: z.string().max(320),
  body: z.string().min(1).max(6100),
  source_trajectories: z.array(z.string().max(240)),
  origin: z.enum(['sleep', 'resource']),
  /** The agent wrote it by itself, so it may also update and delete it. */
  auto: z.boolean().optional(),
  file: z.string().optional(),
  baseline: z.number().optional(),
  candidate: z.number().optional(),
  validation: z.array(z.string()).optional(),
})
export type Skill = z.infer<typeof Skill>
/** A skill from a document that the agent does not use yet. */
export const Draft = Skill.extend({
  /** The result of its test. Only a draft that did not help is still a draft after it. */
  test: SkillTest.optional(),
  /** Why its last test did not finish, and when that was. */
  problem: text.optional(),
  tried: z.number().optional(),
})
export type Draft = z.infer<typeof Draft>
export const Trial = z.object({
  proof: BuildProof.optional(),
  state: z.enum(['waiting', 'review', 'rejected']),
  mode: z.enum(['resource', 'sleep']),
  /** The agent tests and applies it by itself. */
  auto: z.boolean().optional(),
  rev: z.number(),
  round: z.number(),
  baseline: z.number().min(0).max(1).optional(),
  candidate: z.number().min(0).max(1).optional(),
  gate: z.string().optional(),
  skill: Skill.optional(),
  train: z.array(z.string()).default([]),
  validation: z.array(z.string()).default([]),
  requests: z
    .array(z.object({ id: key, prompt: z.string().max(50000), max_tokens: z.number() }))
    .max(30)
    .default([]),
  examples: z
    .array(
      z.object({
        client: Client,
        id: z.string(),
        intent: z.string().max(240),
        expected: z.string().max(128),
      }),
    )
    .max(12)
    .default([]),
  answers: z.record(key, z.string().max(8000)).default({}),
  fileHash: z.string().optional(),
})
export type Trial = z.infer<typeof Trial>
const active = z.object({
  /** Apps this project uses, the latest first. */
  apps: z.array(AppUse).max(maxApps).optional(),
  skills: z.array(Skill).max(maxSkills).optional(),
  rules: z.array(note),
  checks: z.array(check),
  automatic: z.array(check),
  blocked: z.array(key),
  /** What the user tells this agent, for every session of every client. */
  instructions: Instructions.optional(),
})
export type Policy = z.infer<typeof active>
export const iconShapes = [
  'bot',
  'crab',
  'bunny',
  'cat',
  'fox',
  'owl',
  'ghost',
  'frog',
  'bear',
  'bat',
  'slime',
  'sprout',
  'panda',
  'penguin',
  'chick',
  'dog',
  'dino',
  'whale',
  'octopus',
  'bee',
  'mushroom',
  'pumpkin',
  'star',
  'cloud',
] as const
export const iconMotions = [
  'none',
  'blink',
  'float',
  'bounce',
  'tilt',
  'pulse',
  'swing',
  'spin',
  'dance',
  'jump',
  'jelly',
  'flip',
  'shake',
  'drift',
] as const
export const iconSpeeds = ['slow', 'normal', 'fast'] as const
export const iconFaces = ['classic', 'happy', 'wink', 'sleepy', 'focus', 'sparkle'] as const
export const iconHats = [
  'none',
  'crown',
  'headphones',
  'bow',
  'wizard',
  'halo',
  'flower',
  'cap',
] as const
export const iconEffects = ['none', 'glow', 'sparkles', 'orbit', 'hearts'] as const
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)
export const AgentIcon = z
  .object({
    shape: z.enum(iconShapes),
    color: hexColor,
    motion: z.enum(iconMotions),
    speed: z.enum(iconSpeeds),
    accent: hexColor.optional(),
    eyes: hexColor.optional(),
    face: z.enum(iconFaces).optional(),
    hat: z.enum(iconHats).optional(),
    effect: z.enum(iconEffects).optional(),
    hover: z.enum(iconMotions).optional(),
    working: z.enum(iconMotions).optional(),
    waiting: z.enum(iconMotions).optional(),
    intensity: z.number().int().min(25).max(175).optional(),
    blink: z.boolean().optional(),
    /** React to project activity and the local calendar unless disabled or still. */
    adaptive: z.boolean().optional(),
    /** Replaces the shape with a 16 × 16 drawing. Zero is transparent. */
    pixels: z
      .string()
      .regex(/^[0-4]{256}$/)
      .regex(/[1-4]/)
      .optional(),
  })
  .strict()
export type AgentIcon = z.infer<typeof AgentIcon>

const routeKey = z.string().regex(/^[0-9a-f]{32}$/)
export const Agent = z.object({
  id,
  root: z.string(),
  name: slug,
  client: Client,
  icon: AgentIcon.optional(),
  /** What kind of project it is, see `modeOf`. Any name, because a newer app can have saved it. */
  mode: z.string().max(40).optional(),
  approved: z.array(ApprovedWork).max(maxApproved).optional(),
  rev: z.number(),
  version: z.number(),
  routeKeys: z.array(routeKey).optional(),
  /** Servers in the settings of a client that sessions here do without, such as `claude/docs`. */
  unused: z.array(z.string().max(120)).max(500).optional(),
  /** The same for skills, by their names. */
  unusedSkills: z.array(z.string().max(120)).max(500).optional(),
  settings: z.object({
    enabled: z.boolean(),
    source,
    interval: z.number(),
    poll: z.number(),
    error: text,
    /** Off: new sessions keep the tools of the client. Missing means on. */
    freehand: z.boolean().optional(),
    /** Missing means as before these were two features, see `onDemand`. */
    onDemand: OnDemand.optional(),
    /** Catch up installed profiles after a Fledgent update. Off until chosen. */
    autoProfiles: z.boolean().optional(),
    /** Off: the Running page never asks GitHub for the CI runs. Missing means on. */
    builds: z.boolean().optional(),
    /** Its sessions can send each other messages. Missing means off. */
    messages: z.boolean().optional(),
    /** After so many, a session waits until the user allows more. Missing means that nobody counts. */
    messageLimit: MessageLimit.optional(),
    /** The user has read the compatibility warning for this project. */
    allowMoreSkills: z.boolean().optional(),
    runDefaults: z.record(Client, RunOptions).optional(),
  }),
  profiles: z.object(each(() => z.string().optional())),
  grow: Grow.optional(),
  sleepAuto: z.boolean().optional(),
  sleepFingerprint: z.string().optional(),
  sleepError: text.optional(),
  trial: Trial.optional(),
  documents: Documents.extend({
    drafts: z.array(Draft).max(maxKeptDrafts),
    /** Drafts the user sent to a test, and who answers. */
    queue: z.object({ names: z.array(slug).max(maxKeptDrafts), client: Client }).optional(),
    /** Why the last tests were given up, and when. */
    halted: z.object({ at: z.number(), problem: text }).optional(),
    error: text.optional(),
  }).optional(),
  pending: z.array(note),
  /** What the user wants it to remember, for the clients that have no place for it. */
  memories: z.array(ToldMemory).max(maxTold).optional(),
  sync: SyncState.optional(),
  policy: active,
  undo: z.array(active),
  scan,
  events: z.array(z.object({ at: z.number(), rev: z.number(), kind: z.string(), detail: z.string() })),
})
export type Agent = z.infer<typeof Agent>
export type AgentDocuments = NonNullable<Agent['documents']>
export type Fact = {
  sid: string
  client: Client
  day: string
  /** The time it started. Missing in caches of earlier versions. */
  at?: number
  checks: Record<string, boolean>
  intent?: string
  /** The cached copy of a session that had an intent. The intent itself is never cached. */
  asked?: boolean
  /** The session also worked in another folder. */
  limited?: boolean
  rules: string[]
}
/** What one log file holds. */
export type Found = {
  facts: Fact[]
  /** The log of a sub-agent. */
  child: boolean
}
export type SkillUsage = {
  name: string
  action: 'read' | 'loaded'
  client: Client | 'freehand' | 'cli'
  count: number
  last: number
}
export type Route = {
  key: string
  name: string
  origin: Client | 'freehand' | 'local' | 'builtin'
  description?: string
  tool?: string
  /** The entry of the built-in list this server matches. */
  preset?: PresetId
  localId?: string
  locked?: boolean
  scope: 'user' | 'repo'
  projectFile?: string
  transport: 'stdio' | 'http'
  enabled: boolean
  issue?: Text
  /** Why it only works on demand. Without a reason, a client can also start it itself. */
  bound?: Text
  /**
   * For a server in the settings of a client: whether the sessions of this project use it. A project that
   * is still `chosen` only says so about the browser of a client, because its sessions get no other.
   */
  used?: boolean
  /** Why its client loads it by itself, also when others are loaded on demand. */
  native?: Text
  /** Clients that have the same server in their own settings, so they do not get this one as well. */
  twins?: Client[]
  /** Filled in after the user asks an enabled server for its tools. */
  tools?: RouteTool[]
}
export type View = Omit<Agent, 'undo' | 'profiles'> & {
  usage?: SkillUsage[]
  /** Skills in the folders that the clients read. */
  kit?: Kit
  report?: Report
  guidance?: string
  available?: Record<Client, boolean>
  freehand?: {
    ready: boolean
    issue?: Text
    routes?: Route[]
    /** These clients do not allow the server of Fledgent, so they load everything themselves. */
    refusing?: Client[]
    /** Skills that a client has rules of its own for, so it goes on loading them. `*` is any text. */
    ownSkills?: Partial<Record<Client, string[]>>
    commands?: string[]
    /** Programs on this machine that can download and start listed servers. */
    runners?: string[]
    warnings?: Text[]
  }
  canUndo: boolean
  /** The convention that a waiting one goes against, by the ID of the waiting one. */
  against?: Record<string, string>
  /** The folder of the project is missing, so nothing can be started or saved in it. */
  folderGone?: boolean
  running: boolean
  /** The background process of this agent is alive. */
  awake?: boolean
  /** Its memories get better without a question. That happens while the app is open. */
  memoryAuto?: boolean
  /** The latest test of skills from each source. */
  evaluation?: Evaluations
  terminal?: TerminalState
  /**
   * `how` is `app` without a file, because only sessions from Fledgent know the project then, `shared`
   * when others see the file, and `edited` when a person has changed such a file.
   */
  profiles: Record<
    Client,
    {
      path: string
      state: 'absent' | 'ready' | 'modified' | 'stale'
      how?: 'app' | 'shared' | 'edited'
    }
  >
  /** A version before the files could move does not say it. */
  files?: FilesBrief
}
export type VaultState = { count: number; unlocked: boolean }
export type Snapshot = {
  vault?: VaultState
  agents: View[]
  /** Kept out of agent selection and all actions that require a writable project. */
  unreadable?: { name: string; root: string; problem: Text }[]
  cli: string
  rates?: Price[]
  /** Changes with everything else in here. */
  mark?: string
  /** What the app has done about the memories by itself. */
  tidied?: Tidied
  /** Only in the answer to a change of the storage, or of a memory. */
  storage?: StorageDone
  memory?: MemoryDone
  sync?: SyncDone
}
/** The answer to a `list` with the mark of the state that the page already shows. */
export type Unchanged = { unchanged: true }
const ref = { id, version: z.number().int().nonnegative() }
/** For requests about the whole computer. They also work before the first agent exists. */
const anyRef = { id: ref.id.optional(), version: ref.version.optional() }
export const Request = z.discriminatedUnion('op', [
  ...skillRequests(ref),
  ...appRequests(ref),
  ...documentRequests(ref),
  growRequest(ref),
  ...storageRequests,
  ...memoryRequests,
  z.object({ op: z.literal('unlockVault'), ...ref, passphrase: Passcode }).strict(),
  z.object({ op: z.literal('lockVault'), ...ref }).strict(),
  z.object({ op: z.literal('changePasscode'), ...ref, current: Passcode, next: Passcode }).strict(),
  z
    .object({
      op: z.literal('saveMcp'),
      ...ref,
      spec: LocalSpec,
      protect: Protection.optional(),
      /** Also turn it on for this agent. */
      enable: z.boolean().optional(),
      replace: z
        .string()
        .regex(/^[0-9a-f]{32}$/)
        .optional(),
    })
    .strict(),
  z.object({ op: z.literal('deleteMcp'), ...ref, localId: z.string().regex(/^[0-9a-f]{32}$/) }).strict(),
  z
    .object({ op: z.literal('forgetMcpKey'), ...ref, localId: z.string().regex(/^[0-9a-f]{32}$/) })
    .strict(),
  /**
   * `live` also asks the installed clients for the limits of their plans. Without `all` only the
   * report of the named agent is saved. `auto`: the app reads by itself because an agent is open.
   */
  z
    .object({
      op: z.literal('costScan'),
      ...anyRef,
      all: z.boolean(),
      live: z.boolean().optional(),
      auto: z.boolean().optional(),
    })
    .strict(),
  z.object({ op: z.literal('price'), ...anyRef, rate: Price, remove: z.boolean().optional() }).strict(),
  z.object({ op: z.literal('sleepAuto'), ...ref, enabled: z.boolean() }).strict(),
  z
    .object({
      op: z.literal('drive'),
      ...ref,
      client: Client,
      /** The most calls for this run. Without it, the run goes on until the draft is done. */
      limit: z.number().int().min(1).optional(),
      /** The language of the terminal in the app. */
      locale: z.string().max(12).optional(),
      size: TerminalSize.optional(),
    })
    .strict(),
  z.object({ op: z.literal('sleep'), ...ref }).strict(),
  z.object({ op: z.literal('quickLearn'), ...ref }).strict(),
  z
    .object({
      op: z.literal('answers'),
      ...ref,
      answers: z.record(key, z.string().trim().min(1).max(8000)),
    })
    .strict(),
  z
    .object({
      op: z.literal('distill'),
      ...ref,
      file: z.string().max(512),
      query: z.string().trim().min(2).max(140),
    })
    .strict(),
  z.object({ op: z.literal('resolve'), ...ref, accept: z.boolean() }).strict(),
  z.object({ op: z.literal('removeSkill'), ...ref, name: slug }).strict(),
  /** `seen` is the mark of the last answer. The new one is empty when nothing has changed since. */
  z
    .object({
      op: z.literal('list'),
      seen: z.string().max(64).optional(),
      /** The project on the screen. Only the files of this one are looked at. */
      open: id.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('create'),
      name: slug,
      root: z.string().min(1).max(4096),
      /** Without one, the app takes the one that it suggests. */
      client: Client.optional(),
      icon: AgentIcon.optional(),
      /** Where the files of the project go. Without one, Fledgent keeps them. */
      files: z.enum(filePlaces).optional(),
      /** The source controls whose rule can count for more than this project. */
      agreed: z.array(z.string().max(40)).max(20).optional(),
      /** The folder is new. `git` also starts a repository in it. */
      make: z.object({ git: z.boolean() }).strict().optional(),
    })
    .strict(),
  /** A null icon restores the default. */
  z.object({ op: z.literal('setIcon'), ...ref, icon: AgentIcon.nullable() }).strict(),
  /** What kind of project it is. Nothing else of it changes. */
  z.object({ op: z.literal('setMode'), ...ref, mode: z.enum(projectModes) }).strict(),
  /** Reconnect a missing project after the user chooses its new location. */
  z.object({ op: z.literal('relocateProject'), ...ref, root: z.string().min(1).max(4096) }).strict(),
  z
    .object({
      op: z.literal('restoreProfile'),
      ...ref,
      client: Client,
      revision: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  /** Takes a project out of the app. Its folder stays, and so do the sessions of the clients. */
  z.object({ op: z.literal('removeAgent'), ...ref }).strict(),
  z
    .object({
      op: z.literal('auto'),
      ...ref,
      enabled: z.boolean(),
      source,
      interval: z.number().int().min(3).max(86400),
    })
    .strict(),
  z
    .object({
      op: z.literal('runDefaults'),
      ...ref,
      client: Client,
      options: RunOptions,
      /** Only an explicit choice in project settings changes the preferred client. */
      makeDefault: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('launch'),
      ...ref,
      client: Client,
      options: RunOptions.optional(),
      /** What the client starts with. Without it, the user types the first request. */
      task: z.string().trim().min(1).max(8000).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('route'),
      ...ref,
      key: z.string().regex(/^[0-9a-f]{32}$/),
      enabled: z.boolean(),
    })
    .strict(),
  z.object({ op: z.literal('routeTools'), ...ref, key: z.string().regex(/^[0-9a-f]{32}$/) }).strict(),
  z.object({ op: z.literal('freehand'), ...ref, enabled: z.boolean() }).strict(),
  z.object({ op: z.literal('onDemand'), ...ref, enabled: z.boolean() }).strict(),
  /** Whether the sessions of the project can send each other messages. Off takes back what waits. */
  z.object({ op: z.literal('messages'), ...ref, enabled: z.boolean() }).strict(),
  z.object({ op: z.literal('messageLimit'), ...ref, most: MessageLimit.nullable() }).strict(),
  /** The user chose to let this project exceed the limit in 0.21.0. */
  z.object({ op: z.literal('allowMoreSkills'), ...ref }).strict(),
  /** Whether the Running page may ask GitHub for the CI runs of the project. */
  z.object({ op: z.literal('builds'), ...ref, enabled: z.boolean() }).strict(),
  /** Whether the sessions of this project use a server of a client. Its settings stay as they are. */
  z.object({ op: z.literal('serverUse'), ...ref, key: routeKey, used: z.boolean() }).strict(),
  /** Asks a client to take a server of Fledgent into its own settings. Only the user starts this. */
  z.object({ op: z.literal('installServer'), ...ref, key: routeKey, client: Client }).strict(),
  z
    .object({
      op: z.literal('skillUse'),
      ...ref,
      skills: z.array(z.string().min(1).max(120)).min(1).max(500),
      used: z.boolean(),
    })
    .strict(),
  z.object({ op: z.literal('autoProfiles'), ...ref, enabled: z.boolean() }).strict(),
  /** One memory for all clients of the project. The answer can be taken back like any change of one. */
  z.object({ op: z.literal('syncShare'), ...ref, on: z.boolean() }).strict(),
  z.object({ op: z.literal('syncSolve'), ...ref, ...SyncSolve }).strict(),
  z.object({ op: z.literal('syncUndo'), ...ref, ...SyncUndo }).strict(),
  z.object({ op: z.literal('syncLeave'), ...ref, ...SyncLeave }).strict(),
  z.object({ op: z.literal('syncAuto'), ...ref, ...SyncAuto }).strict(),
  z.object({ op: z.literal('setUp'), ...ref, ...SetUp }).strict(),
  /** An empty text takes them away. */
  z
    .object({
      op: z.literal('instructions'),
      ...ref,
      text: Instructions,
      previous: Instructions.optional(),
      decisions: GuideDecisions.optional(),
    })
    .strict(),
  z.object({ op: z.literal('install'), ...ref, client: Client }).strict(),
  // `auto`: the app reads the history by itself because the agent was opened.
  z.object({ op: z.literal('scan'), ...ref, source, auto: z.boolean().optional() }).strict(),
  z.object({ op: z.literal('rollback'), ...ref }).strict(),
  z
    .object({
      op: z.literal('review'),
      ...ref,
      action: z.enum(['adopt', 'dismiss', 'approve', 'revoke']),
      key,
    })
    .strict(),
])
export type Request = z.infer<typeof Request>
/** What a long request is doing now. Counts and names only, and gone when it ends. */
export type Progress = {
  key: string
  op: Request['op']
  /** The agent it is for. Without one it is about the whole computer. */
  id?: string
  /** Nobody asked for it just now: the app or the agent started it by itself. */
  auto?: boolean
  phase: 'finding' | 'reading' | 'learning' | 'engine' | 'testing' | 'setup'
  since: number
  files: number
  of: number
  bytes: number
  total: number
  sessions: number
  /** Lines of guidance found in documents. */
  lines?: number
  /** The agent being read, when a request reads several. */
  agent?: string
  step?: number
  steps?: number
  /** A test asks in rounds, and the steps are those of one round. */
  round?: number
  /** The run that asks a client right now. */
  run?: string
  /** The parts of an app, by `partKey`. */
  parts?: Record<string, PartState>
}
export type Follow = (now: Partial<Progress>) => void
export type ProfileReview = { current: string; replacement: string; revision: string; backup: string }
/** Requests answered without a snapshot. */
export type Ask =
  | { op: 'profileReview'; id: string; client: Client }
  | { op: 'progress' }
  /** `live` first asks the clients for their plan limits, unless that was minutes ago. It takes seconds. */
  | { op: 'usage'; live?: boolean }
  | { op: 'live'; id: string }
  | LiveAsk
  | { op: 'evaluation'; id: string }
  | { op: 'machine' }
  /** Whether somebody is signed in to an installed client. The client itself answers, in seconds. */
  | { op: 'signedIn'; client: Client }
  /** The line that signs somebody in with a client, for a terminal of their own. */
  | { op: 'signInLine'; client: Client; service: string }
  | NearbyAsk
  | GuideAsk
  | SyncAsk
  | SetupAsk
  | WrittenAsk
  | MarketAsk
  | TerminalAsk
  | StorageAsk
  | MemoryAsk
  | PreviewAsk
  | WorkAsk
  | FilesAsk
  | import('./team').TeamAsk
  | FindAsk
  | MessageAsk
export type AskReply = {
  ok: true
  data:
    | Unchanged
    | ProfileReview
    | Progress[]
    | Usage
    | Live
    | LiveWorks
    | LiveUsual
    | LiveChanged
    | LiveContainers
    | LiveContainerLog
    | LiveBuilds
    | MessageReply
    | LiveJobs
    | LiveSource
    | LiveCommitted
    | LiveDiff
    | Machine
    | boolean
    | Guides
    | SyncLook
    | WrittenFiles
    | FilePlan
    | FilesLook
    | FoundFolder[]
    | FolderLook
    | Nearby[]
    | Evaluations
    | Market
    | MarketNote[]
    | MarketDetail
    | RunModel[]
    | Shell[]
    | OpenShell[]
    | TerminalPart
    | TerminalPage
    | CompactPage[]
    | AgentTerminal[]
    | ElsewhereSession[]
    | TerminalNews
    | ListNews<ElsewhereSession>
    | Matches
    | SearchPage
    | StorageTotals
    | StorageParts
    | StoredPage
    | StoredIds
    | MemoryReply
    | Results
    | ResultText
    | WorkList
    | WorkItem
    | FolderPage
    | import('./files').FileMarks
    | import('./team').TeamReply
    | import('./files').WorkFolder
    | FileVersion
    | ProjectFile
    | FileLines
    | string[]
    | FoundName[]
    | TaskExclusion
    | number[]
    | FoundFiles
    | FoundLines
    | string
    | null
}
export type Reply = { ok: true; data: Snapshot } | { ok: false; error: string; message?: Message }
export const Legacy = z.object({
  root: z.string(),
  name: z.string().optional(),
  client: z.string().optional(),
  revision: z.number().int().nonnegative().optional(),
  approved: z.record(z.object({ command: z.string() })).optional(),
  pending: z.record(z.object({ text: z.string() })).optional(),
  adopted: z.record(z.object({ text: z.string() })).optional(),
  blocked_checks: z.array(key).optional(),
})

/** The CLI and the desktop copy the same SkillLens SkillSet, excluding local replay metadata. */
export function skillSet(skills: readonly Skill[]) {
  return {
    skills: skills.map((s) => ({
      name: s.name,
      description: s.description,
      body: s.body,
      source_trajectories: s.source_trajectories,
      scripts: [],
      references: [],
    })),
    extraction_method: 'fledgent',
    extractor_model: 'handoff',
  }
}
