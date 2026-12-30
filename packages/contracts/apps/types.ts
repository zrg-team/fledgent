import { z } from 'zod'
import { Client } from '../clients'
import { Pick, type MarketPick } from '../skills'
import { text } from '../text'
import type { ProgramId } from '../programs'
import type { AppId } from './index'

export const appGroups = [
  'games',
  'video',
  'models',
  'design',
  'sound',
  'documents',
  'software',
  'setups',
] as const
export type AppGroup = (typeof appGroups)[number]

/**
 * A ready-made way of working for one kind of result: instructions, skills, tools and programs.
 * Rules for this list: a new project works after one click, no key or account is needed, and
 * everything it installs can be read before. Names, descriptions and example requests live in
 * packages/i18n under the appText namespace.
 */
export type App = {
  id: AppId
  group: AppGroup
  skills: MarketPick[]
  /** Built-in tools by name, and servers from the list of presets by id. */
  tools: string[]
  /** `must`: nothing useful can be made without it. `nice`: one part of the work needs it. */
  programs: { id: ProgramId; need: 'must' | 'nice' }[]
  /** What the agent is told in every session of the project. The user can change it. */
  brief: string
}
/** Example requests of an app in the appText catalog. */
export const appTries = ['try1', 'try2', 'try3'] as const

export const maxBrief = 6000
export const maxApps = 3
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
/** A skill or tool that the app uses. `own`: it was not there before the app. */
const part = z.object({ id: z.string().max(240), name: z.string().max(120), own: z.boolean() })
/**
 * An app in one project. The instructions are kept here, so a new version of Fledgent never
 * changes what an agent was told.
 */
export const AppUse = z.object({
  // Not limited to the current list, which can lose an app with an update.
  id: slug,
  at: z.number(),
  brief: z.string().max(maxBrief),
  skills: z.array(part).max(24),
  tools: z.array(part).max(48),
  /** What could not be set up, and why. */
  missed: z
    .array(z.object({ kind: z.enum(['skill', 'tool', 'profile']), id: z.string().max(240), why: text }))
    .max(72),
})
export type AppUse = z.infer<typeof AppUse>
export type PartKind = AppUse['missed'][number]['kind']
/** One part while an app is being set up, by `partKey`. */
export type PartState = 'doing' | 'done' | 'there' | 'missed'
export const partKey = (kind: PartKind, id: string) => kind + ' ' + id

export function appRequests<R extends z.ZodRawShape>(ref: R) {
  return [
    z
      .object({
        op: z.literal('useApp'),
        ...ref,
        app: slug,
        /** The client that gets a profile, so that the first request can start at once. */
        client: Client,
        /** The instructions if the user changed them. */
        brief: z.string().trim().min(1).max(maxBrief).optional(),
        /** The parts that the user wants. Without them the app gets all of its parts. */
        skills: z.array(Pick).max(24).optional(),
        tools: z.array(z.string().max(64)).max(48).optional(),
        /** Skills whose warnings the user has read and accepted. */
        risks: z.array(z.string().max(240)).max(24).optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('dropApp'),
        ...ref,
        app: slug,
        /** Also take away what only this app brought along. */
        skills: z.boolean(),
        tools: z.boolean(),
      })
      .strict(),
  ] as const
}
