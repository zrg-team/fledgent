import { z } from 'zod'
import { Client, clients } from './clients'

/** One installed skill: short(scope and name) of the folder it lives in. */
export const kitId = z.string().regex(/^[0-9a-f]{16}$/)

/** What a local check looks at. Every one has a text in the `skills` catalog. */
export const checkIds = [
  'format',
  'name',
  'about',
  'trigger',
  'size',
  'links',
  'safety',
  'content',
  'copies',
] as const
export type CheckId = (typeof checkIds)[number]
export type SkillCheck = {
  id: CheckId
  state: 'pass' | 'warn' | 'fail'
  /** What was measured or found, such as a number of lines or a file name. */
  detail?: string | number
}
export type Grade = 'A' | 'B' | 'C' | 'D' | 'F'
export const lowGrades: readonly Grade[] = ['D', 'F']

/** The result of a test that ran on the subscription of a signed-in client. */
export const SkillTest = z.object({
  at: z.number(),
  client: Client,
  tasks: z.number(),
  /** Share of checks passed with and without the skill, from 0 to 1. */
  with: z.number().min(0).max(1),
  without: z.number().min(0).max(1),
  /** Share of requests for which the right skill was picked. */
  trigger: z.number().min(0).max(1).optional(),
})
export type SkillTest = z.infer<typeof SkillTest>

export type SkillUse = {
  /** Different sessions, in this repo and in every folder. */
  here: number
  all: number
  /** The latest use, 0 when there was none. */
  last: number
  /** The latest time its files were mentioned or changed without using it. */
  seen: number
  clients: Partial<Record<Client, number>>
}
export type SkillAdvice =
  | 'keep'
  /** Used, but only in other folders. */
  | 'elsewhere'
  /** Too new to judge. */
  | 'new'
  /** No history to judge from. */
  | 'unknown'
  | 'unused'
  | 'stale'
  | 'weak'
  | 'broken'
/** The kinds of advice that suggest taking a skill away. */
export const removable: readonly SkillAdvice[] = ['unused', 'stale', 'weak', 'broken']

export const SkillOrigin = z.object({
  registry: z.enum(['skills.sh', 'skillmd', 'fledgent', 'github']),
  /** owner/repo/skill or owner/skill. */
  id: z.string().max(240),
  at: z.number(),
})
export type SkillOrigin = z.infer<typeof SkillOrigin>

export type InstalledSkill = {
  id: string
  name: string
  description: string
  /** `learned` skills are part of the agent and were made by Fledgent. */
  scope: 'repo' | 'user' | 'learned'
  /** Clients that load it by themselves. */
  clients: Client[]
  /** Folders as shown to the user, from the repo or from the home folder. */
  places: string[]
  linked: boolean
  /** Tokens that every session pays for the name and description. */
  tokens: number
  /** Tokens of the instructions, read when the skill is used. */
  body: number
  lines: number
  files: number
  scripts: number
  installed: number
  /** Only the user can start it. */
  manual: boolean
  /** Any client can read it as a text. One with settings of its own only works in its client. */
  plain: boolean
  checks: SkillCheck[]
  score: number
  grade: Grade
  use?: SkillUse
  /** Without a client it is from requests of past sessions, whichever client had them. */
  test?: Omit<SkillTest, 'client'> & { client?: Client }
  origin?: SkillOrigin
  advice: SkillAdvice
  /** The user chose to keep it, so it is never suggested. */
  kept: boolean
}
export type RemovedSkill = {
  id: string
  name: string
  scope: 'repo' | 'user'
  places: string[]
  at: number
}
export type Kit = {
  /** When the history was last read for uses. 0 when it never was. */
  at: number
  /** How many days back the oldest log goes. */
  days: number
  skills: InstalledSkill[]
  removed: RemovedSkill[]
}

export const registries = ['skills.sh', 'skillmd'] as const
export type Registry = (typeof registries)[number]
/** Skills can also come with this program. The market does not list those. */
export const shops = [...registries, 'fledgent'] as const
export type Shop = (typeof shops)[number]
export const topics = [
  'design',
  'frontend',
  'backend',
  'testing',
  'review',
  'docs',
  'agents',
  'data',
  'devops',
  'security',
  'mobile',
  'marketing',
  'media',
  'planning',
  'other',
] as const
export const Topic = z.enum(topics)
export type Topic = z.infer<typeof Topic>
export const marketViews = ['popular', 'rising', 'fits', 'official', 'reviewed'] as const
export type MarketView = (typeof marketViews)[number]

/** owner/repo/skill at skills.sh or GitHub, owner/skill at SkillMD. */
export const marketId = z
  .string()
  .max(240)
  .regex(/^[\w.-]+(?:\/[\w.:-]+){1,2}$/)
  .refine((v) => v.split('/').every((part) => !/^\.+$/.test(part)))
export type MarketSkill = {
  registry: Registry
  id: string
  name: string
  /** The person or repo that publishes it. */
  source: string
  topic: Topic
  description?: string
  installs?: number
  /** Installs of the last 8 weeks, oldest first. */
  weekly?: number[]
  /** Growth of the last full week against the one before, 0.2 for 20 %. */
  growth?: number
  official: boolean
  verified: boolean
  rating?: number
  ratings?: number
  /** The part of this repo it fits, such as `react`. */
  fits?: string
  installed: boolean
  /** Filled in once the skill itself was downloaded and checked. */
  note?: MarketNote
}
export type TopicShare = {
  topic: Topic
  skills: number
  installs: number
  /** Installs of the last 8 weeks, oldest first. */
  weekly: number[]
}
export type Market = {
  /** When the list was downloaded. */
  at: number
  items: MarketSkill[]
  /** Matches of the current view, or of the search. */
  found: number
  more: boolean
  /** Another question without `first` gives newer or more skills. */
  partial: boolean
  /** Registries that did not answer. An older copy may be shown instead. */
  missing: Registry[]
  /** All skills listed at skills.sh, and how many of the most used ones were compared. */
  listed: number
  compared: number
  topics: TopicShare[]
  /** What this repo is made of. Found locally and never sent. */
  stack: string[]
}
/** What a card shows after the skill itself was downloaded and checked. */
export type MarketNote = {
  registry: Shop
  id: string
  description: string
  license?: string
  grade: Grade
  score: number
  tokens: number
  body: number
  files: number
  scripts: number
}
export type Audit = {
  provider: string
  status: 'pass' | 'warn' | 'fail'
  summary: string
  at?: string
}
export type MarketDetail = MarketNote & {
  name: string
  source: string
  /** Where its source can be read. Empty for a skill that comes with this program. */
  link: string
  text: string
  checks: SkillCheck[]
  list: { path: string; size: number; script: boolean }[]
  audits: Audit[]
  stars?: number
  pushed?: string
  installed: boolean
  /** Installing it asks for one more confirmation. */
  risky: boolean
}

export const Pick = z.object({ registry: z.enum(shops), id: marketId }).strict()
const pick = Pick
export type MarketPick = z.infer<typeof pick>
/** A name in a registry, or a link that the user pasted. */
export const SkillSource = z.union([
  pick,
  z.object({ link: z.string().trim().min(3).max(400) }).strict(),
])
export type SkillSource = z.infer<typeof SkillSource>
const from = SkillSource
/** Questions about the skill market. They need the network and change nothing. */
export const MarketAsk = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('market'),
      agent: z.string().max(40).optional(),
      view: z.enum(marketViews),
      topic: Topic.optional(),
      /** Sent to the registries, so the interface says so. */
      query: z.string().trim().max(80).optional(),
      count: z.number().int().min(1).max(240).default(24),
      fresh: z.boolean().optional(),
      /** Answer with what is at hand. The registries can take ten seconds for a page. */
      first: z.boolean().optional(),
    })
    .strict(),
  z.object({ op: z.literal('marketNotes'), picks: z.array(pick).min(1).max(24) }).strict(),
  z.object({ op: z.literal('marketSkill'), agent: z.string().max(40).optional(), from }).strict(),
])
export type MarketAsk = z.input<typeof MarketAsk>

/** Model calls for one skill: tasks, two answers, the judge and the choice of a skill. */
export const callsPerTest = 5
/** Skills that one test request can hold. */
export const maxTests = 8
/** Unused for so long, or installed for so long without a use. */
export const newDays = 14
export const staleDays = 60

/** The skill operations of an agent. `ref` holds its id and version. */
export function skillRequests<R extends z.ZodRawShape>(ref: R) {
  return [
    z.object({ op: z.literal('checkSkills'), ...ref }).strict(),
    z
      .object({
        op: z.literal('testSkills'),
        ...ref,
        client: Client,
        ids: z.array(kitId).min(1).max(maxTests),
      })
      .strict(),
    z.object({ op: z.literal('removeSkills'), ...ref, ids: z.array(kitId).min(1).max(200) }).strict(),
    z.object({ op: z.literal('restoreSkill'), ...ref, removed: kitId }).strict(),
    z.object({ op: z.literal('keepSkill'), ...ref, skill: kitId, keep: z.boolean() }).strict(),
    z
      .object({
        op: z.literal('installSkill'),
        ...ref,
        from,
        clients: z.array(Client).min(1).max(clients.length),
        scope: z.enum(['repo', 'user']),
        /** The user saw the warnings about this skill and wants it anyway. */
        risk: z.boolean().optional(),
      })
      .strict(),
  ] as const
}
