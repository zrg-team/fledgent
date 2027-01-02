import { z } from 'zod'
import { Client } from './clients'
import { LocalSpec, Protection } from './extras'
import type { RouteTool } from './freehand'
import { SkillSource } from './skills'
import { WorkContext, type WorkAbout, type WorkMade } from './work'

const name = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .regex(/^[^\x00\r\n]+$/)
const key = z.string().regex(/^[a-z][a-z0-9-]{1,63}$/)
const choice = z.enum(['look', 'ask', 'all'])
const part = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,36}$/)
  .optional()
const color = z
  .string()
  .regex(/^#[a-fA-F0-9]{6}$/)
  .optional()
const look = z
  .object({
    shape: part,
    hat: part,
    glasses: part,
    face: part,
    neck: part,
    outfit: part,
    back: part,
    right: part,
    left: part,
    eyes: part,
    main: color,
    top: color,
    detail: color,
  })
  .strict()
export type TeamLook = z.infer<typeof look>
const token = z.string().regex(/^[a-f0-9]{32}$/)
const selection = {
  project: z.boolean(),
  own: z.array(name).max(500),
  off: z.array(name).max(500),
}
const profile = {
  prompt: z
    .string()
    .max(4000)
    .regex(/^[^\x00]*$/),
  always: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(160)
        .regex(/^[^\x00\r\n]+$/),
    )
    .max(5),
  skills: z
    .object({
      ...selection,
      texts: z.record(name, z.string().max(4000)),
      packages: z.record(name, token).optional(),
    })
    .strict(),
  servers: z
    .object({
      ...selection,
      keys: z.record(name, token).optional(),
      right: choice,
      rights: z.record(name, choice),
      tools: z.record(name, z.record(name, z.boolean())),
    })
    .strict(),
}
/**
 * Where a member keeps what it learns. It writes to one place at most, so that nobody has to guess where a
 * note went: `private` and `reads` have notes of their own, and `reads` also knows those of the project but
 * never changes them. `project` works with those alone.
 */
export const memoryModes = ['off', 'private', 'reads', 'project'] as const
const memoryMode = z.enum(memoryModes)
export type MemoryMode = z.infer<typeof memoryMode>
export const TeamMember = z
  .object({
    id: key,
    name: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[^@\x00\r\n]+$/),
    role: key,
    title: z
      .string()
      .trim()
      .max(64)
      .regex(/^[^\x00\r\n]*$/),
    ...profile,
    client: Client.optional(),
    memory: z.object({ mode: memoryMode }).strict(),
    look,
    defaults: name,
    base: z.object(profile).strict().optional(),
  })
  .strict()
export type TeamMember = z.infer<typeof TeamMember>

// A drafting client only sees the editable parts of a member. In particular, it
// cannot choose the member id, project character or private installation tokens.
const wardrobe = look.omit({ shape: true })
const draftSkills = profile.skills.omit({ packages: true })
const draftServers = profile.servers.omit({ keys: true })
const draftMemory = z
  .object({
    mode: memoryMode,
    notes: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(16000)
          .regex(/^[^\x00]*$/),
      )
      .max(100),
  })
  .strict()
const identity = {
  name: TeamMember.shape.name,
  title: TeamMember.shape.title,
  role: key,
  client: Client.nullable(),
  prompt: profile.prompt,
  always: profile.always,
}
const message = z.string().trim().min(1).max(4000)
const draft = z
  .object({
    // Selected in the editor. The proposal tool cannot change the target or its revision.
    editing: z
      .object({ member: key, revision: z.number().int().min(0) })
      .strict()
      .optional(),
    current: z
      .object({
        ...identity,
        look: wardrobe,
        skills: draftSkills,
        servers: draftServers,
        memory: draftMemory,
      })
      .strict()
      .optional(),
    choices: z
      .object({
        roles: z.array(key),
        clients: z.array(Client),
        look: z.record(name, z.array(name)),
        lessons: z.array(name),
        skills: z.array(name),
        servers: z.array(z.object({ name, tools: z.array(name) }).strict()),
      })
      .strict(),
  })
  .strict()
export type TeamDraft = z.infer<typeof draft>
/** Only an explicit tool call can propose changes. Conversation text is never executed. */
export const TeamSuggestion = z
  .object({
    ...identity,
    look: wardrobe,
    skills: draftSkills.partial(),
    servers: draftServers.partial(),
    memory: draftMemory.partial(),
  })
  .partial()
  .strict()
export type TeamSuggestion = z.infer<typeof TeamSuggestion>
const id = z.string().regex(/^ra-[a-f0-9]{24}$/)
const note = z
  .object({
    op: z.enum(['list', 'add', 'edit', 'delete', 'share', 'undo']),
    id: z.string().max(512).optional(),
    seen: z.string().max(512).optional(),
    title: z.string().max(240).optional(),
    text: z.string().max(16000).optional(),
    search: z.string().max(600).optional(),
    token: z.string().max(1024).optional(),
  })
  .strict()
const install = { id, member: key, revision: z.number().int().min(0) }
/**
 * The agent of the project itself, for a chat beside a work. It is nobody in the team: it has no role, and
 * its session is an ordinary one.
 */
export const mainAgent = '_main'
/** So many files of the project can go with one question. */
export const maxTeamFiles = 6
export const TeamAsk = z.discriminatedUnion('op', [
  z.object({ op: z.literal('teamCapabilities'), id }).strict(),
  z
    .object({
      op: z.literal('teamRead'),
      id,
      history: z.boolean().optional(),
      pending: z.array(key).max(500).optional(),
      revision: z.number().int().min(0).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('teamSave'),
      id,
      revision: z.number().int().min(0),
      members: z.array(TeamMember).max(250),
    })
    .strict(),
  z
    .object({
      op: z.literal('teamInstallSkill'),
      ...install,
      from: SkillSource,
      risk: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal('teamInstallServer'),
      ...install,
      key: token.optional(),
      confirmed: z.boolean().optional(),
      spec: LocalSpec.optional(),
      protect: Protection.optional(),
    })
    .strict(),
  z.object({ op: z.literal('teamServerTools'), id, member: key, key: token }).strict(),
  z.object({ op: z.literal('teamMemory'), id, member: key, request: note }).strict(),
  z.object({ op: z.literal('teamPreview'), id, member: key, client: Client }).strict(),
  z.object({ op: z.literal('teamSources'), id }).strict(),
  z.object({ op: z.literal('teamPending') }).strict(),
  z.object({ op: z.literal('teamResolve'), request: name, allow: z.boolean() }).strict(),
  z
    .object({
      op: z.literal('teamAsk'),
      id,
      key,
      mode: z.enum(['ask', 'summary', 'discuss', 'describe']),
      text: message,
      draft: draft.optional(),
      members: z.array(key).max(250),
      skipped: z.array(key).max(250).optional(),
      parent: key.optional(),
      // Below the project, with `/` on every system.
      files: z.array(z.string().min(1).max(1024)).max(maxTeamFiles).optional(),
      /** The message is about a version of a work. One member gets it, or without one the main agent. */
      work: WorkContext.optional(),
      /** For this work only. Otherwise the member or the project decides. */
      client: Client.optional(),
      locale: z.enum(['en', 'vi']),
    })
    .strict(),
  z.object({ op: z.literal('teamStop'), id, key }).strict(),
  z.object({ op: z.literal('teamEnter'), id, key }).strict(),
  z.object({ op: z.literal('teamLeave'), id, key, turn: key }).strict(),
  z.object({ op: z.literal('teamOpenSetup'), id, key, turn: key }).strict(),
  z.object({ op: z.literal('teamForget'), id, key }).strict(),
])
export type TeamAsk = z.infer<typeof TeamAsk>
export type TeamAnswer = {
  member: string
  name: string
  client: z.infer<typeof Client>
  /** Interactive agent terminal. Older chats and sample answers can have a recorded run. */
  session?: string
  /** Assistant text from the current live turn. Only completed replies are saved. */
  partial?: string
  suggestion?: TeamSuggestion
  waiting?: boolean
  run?: string
  /** When this member's reply arrived, independent of the time the user sent the message. */
  at?: number
  /** A client may incorporate a follow-up into the same response. */
  state:
    | 'queued'
    | 'sending'
    | 'working'
    | 'continued'
    | 'done'
    | 'quiet'
    | 'failed'
    | 'stopped'
    | 'skipped'
  /** Older recorded answer without a resumable session. */
  local?: boolean
  text?: string
  /** The versions that came of it, for a message about a work. */
  made?: WorkMade[]
  /** The file it was about is no longer what the user saw when they wrote this. */
  changed?: boolean
}
export type TeamQuestion = {
  id: string
  at: number
  text: string
  answers: TeamAnswer[]
  mode: 'ask' | 'summary' | 'discuss' | 'describe'
  live?: boolean
  editing?: TeamDraft['editing']
  initial?: TeamDraft['current']
  parent?: string
  /** What the user added from the project. */
  files?: string[]
  work?: WorkAbout
}
export type TeamBook = {
  members: TeamMember[]
  revision: number
  questions: TeamQuestion[]
  active?: boolean
}
export type TeamNote = {
  id: string
  seen?: string
  own: boolean
  title: string
  text: string
  search?: string
}
export type TeamApproval = {
  id: string
  agent: string
  member: string
  memberName: string
  client: string
  server: string
  tool: string
  arguments: string
  at: number
}
export type TeamSources = {
  name: string
  title: string
  prompt: string
  client: z.infer<typeof Client>
}[]
export type TeamNotes = { shared?: boolean; notes: TeamNote[]; token?: string }
export type TeamReply =
  | { terminal: string }
  | { available: Record<z.infer<typeof Client>, boolean> }
  | TeamBook
  | TeamNotes
  | TeamApproval[]
  | TeamSources
  | { tools: RouteTool[] }
  | { instructions: string }
  | { ok: true }
