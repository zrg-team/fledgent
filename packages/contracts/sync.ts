import { z } from 'zod'
import { Client } from './clients'
import type { Text } from '@fledgent/i18n'

const Area = z.enum(['instructions', 'skills', 'servers'])
const gap = z.string().regex(/^[0-9a-f]{16}$/)
/** A hash, a folder of a skill, or the key of a server. */
const side = z.string().min(1).max(4096)

/** Which side counts where nothing shows the right one: one answer for all of them. */
export const SyncRule = z.union([z.enum(['newer', 'most']), Client])
export type SyncRule = z.infer<typeof SyncRule>
/** Says which side counts. Without a side it is the one that is probably right. */
export const SyncPick = z.object({ gap, side: side.optional() }).strict()

/** What keeps the clients of a project alike. docs/plans/CLIENT-SYNC.md says how. */
export const SyncState = z.object({
  /** All clients use one memory. Missing means that nobody has decided, so they do not. */
  share: z.boolean().optional(),
  /** What Fledgent tells the clients that do not have it. The ID changes with every text in it. */
  solved: z.array(z.object({ id: gap, area: Area, side })).optional(),
  /** The mismatches that the user leaves as they are. */
  left: z.array(gap).optional(),
  /** The clients that were on this computer when something was solved. */
  among: z.array(Client).optional(),
  /** Compare guide files only for clients with sessions in this folder. */
  projectGuides: z.boolean().optional(),
  /** What differs later is settled by this rule when a session starts. Missing means that it waits. */
  rule: SyncRule.optional(),
})
export type SyncState = z.infer<typeof SyncState>

/**
 * Solves these. Without `picks` it is everything that is safe, and with `rest` also what has `choice`:
 * then the side that was changed last counts, the one that most clients have, or the one of a client.
 * No file changes.
 */
export const SyncSolve = {
  picks: z.array(SyncPick).min(1).max(500).optional(),
  rest: SyncRule.optional(),
}
export const SyncUndo = { gaps: z.array(gap).min(1).max(500) }
/** Whether the rule also settles what differs later. Without one it waits for the user. */
export const SyncAuto = { rule: SyncRule.optional(), project: z.boolean().optional() }
export const GuideDecisions = z
  .object({
    picks: z.array(SyncPick).max(500),
    separate: z.array(gap).max(500),
    reopen: z.array(gap).max(500),
  })
  .strict()
export type GuideDecisions = z.infer<typeof GuideDecisions>
export const SyncLeave = { gap, back: z.boolean().optional() }

/** One version of something, and who has it. */
export type SyncSide = {
  /** What a request calls it by. */
  key: string
  clients: Client[]
  places: { file: string; line?: number }[]
  text?: string
  /** The line that the text belongs to, such as the item above it. */
  above?: string
  version?: string
  /** When one of its files was changed last. */
  at?: number
}
/** What is not the same in the settings of a server. `another`: they only share the name. */
export type SyncPart = {
  what: 'another' | 'version' | 'address' | 'arguments' | 'folder' | 'names' | 'values' | 'tools' | 'off'
  /** Which variables, headers or tools. Never a value. */
  names: string[]
}
/** Something that the clients of a project do not have in common. */
export type Mismatch = {
  id: string
  area: z.infer<typeof Area>
  scope: 'project' | 'user'
  /** `unread`: it is there, but a client does not read it. `copies` is only a hint. */
  state: 'differs' | 'missing' | 'unread' | 'copies'
  title: string
  sides: SyncSide[]
  /** The clients that have none of the sides. */
  without: Client[]
  /** It is about all of these files, with so many entries. */
  whole?: number
  /**
   * The side that is probably right. `changed`: only this one has changed since all of them were the
   * same. `project`: only this one fits the project. `later` is no more than a hint.
   */
  likely?: { side: number; why: 'changed' | 'project' | 'later' }
  parts?: SyncPart[]
  /** The files of a skill that are not the same. */
  files?: string[]
  /** Why people have to look at it first. */
  why?: Text
  /** `tell`: the sessions are told. `route`: they reach the server of the project. */
  how?: 'tell' | 'route'
  /** Nothing speaks against it, so it is solved together with others. */
  safe: boolean
  /** Nothing shows which side is right, and one rule for all of them may say it. */
  choice: boolean
  /** The place of the side that each rule would take, when there is a `choice`. */
  by?: Partial<Record<SyncRule, number>>
  /**
   * What becomes of it by itself, with the rule of the project or the usual one. `ask`: the rule
   * would only guess, or people have to repair it. `leave`: it is there on purpose.
   */
  fate: 'ask' | 'make' | 'leave'
  status: 'open' | 'solved' | 'left'
}
export type SyncAsk = { op: 'syncLook'; id: string }
export type SyncLook = {
  /** The clients on this computer. With only one of them there is nothing to compare. */
  clients: Client[]
  /** How many instructions, skills and MCP servers all of them have. */
  same: number
  gaps: Mismatch[]
}
/** What was solved, so that it can be taken back. */
export type SyncDone = { gaps: string[] }
