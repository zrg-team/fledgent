import { z } from 'zod'

/** Total in the project, including skills the user added. */
export const maxSkills = 64
/** Fledgent 0.21.0 refuses the whole list if any one project exceeds this. */
export const maxSkills021 = 12
/** How many of them Fledgent can learn by itself. */
export const maxOwnSkills = 12
/** Conventions an agent may add by itself. All of them are part of every session. */
export const maxOwnRules = 20
/** Questions a client answers at most in one skill test the agent starts by itself. */
export const ownTestLimit = 24
/** Skills from documents that an agent tests by itself in one day. */
export const ownDraftTests = 12

/** What an agent may write, update and delete by itself. Off until the user turns it on. */
export const Grow = z.object({
  sessions: z.boolean().optional(),
  documents: z.boolean().optional(),
  /** When the agent last started a skill test, which uses the plan of a client. */
  tested: z.number().optional(),
  /** The sessions of that test. The next one needs other sessions. */
  seen: z.array(z.string()).max(12).optional(),
  /** Tests of skills from documents that it started by itself, counted for one day from `at`. */
  tests: z.object({ at: z.number(), count: z.number() }).optional(),
  /** When a test of a skill the agent already has did not finish, by the hash of its text. */
  tried: z.record(z.number()).optional(),
})
export type Grow = z.infer<typeof Grow>

/** Tests of skills from documents that an agent may still start by itself today. */
export function testsLeft(grow?: Grow) {
  const { at = 0, count = 0 } = grow?.tests ?? {}
  return Math.max(0, ownDraftTests - (Date.now() - at < 86400000 ? count : 0))
}

export const growRequest = (ref: { id: z.ZodString; version: z.ZodNumber }) =>
  z
    .object({
      op: z.literal('grow'),
      ...ref,
      sessions: z.boolean().optional(),
      documents: z.boolean().optional(),
      /** Learns before the answer, so the interface can show it. The background goes on after. */
      now: z.boolean().optional(),
    })
    .strict()
