import { z } from 'zod'

/** Text documents that can teach a skill. */
export const documentTypes = ['md', 'mdx', 'markdown', 'txt', 'rst'] as const
/** How often an agent reads its documents by itself, in seconds. 0 means only when asked. */
export const readingTimes = [0, 3600, 86400, 604800] as const
export const maxSources = 24
export const maxDocumentDrafts = 12
/** With the ones whose test showed no gain. They stay readable for a while. */
export const maxKeptDrafts = 24

/** Relative inside the repo, a full path elsewhere. */
const place = z.string().trim().min(1).max(512)
const Every = z.number().refine((n) => (readingTimes as readonly number[]).includes(n))
const count = z.number().int().nonnegative()

/** What an agent reads to learn skills. Drafts are added in the agent's own schema. */
export const Documents = z.object({
  sources: z.array(z.object({ path: place, folder: z.boolean() })).max(maxSources),
  every: Every,
  /** The last reading. */
  at: z.number(),
  /** Files that were read. An unchanged hash needs no new draft. */
  files: z.record(z.object({ hash: z.string(), lines: count })),
  /** The names, sizes and times of all files at the last reading. Another value means a change. */
  mark: z.string().optional(),
  /** Drafts the user turned down. They come back only when their text changes. */
  dropped: z.array(z.string()).max(60),
  /** What the last reading did, so the interface can explain an empty result. */
  last: z
    .object({
      files: count,
      changed: count,
      drafts: count,
      /** Changed files without guidance. */
      plain: count,
      skipped: count,
      /** Skills that wait for the next reading, because one reading offers only a few. */
      left: count.default(0),
      /** Skills the agent deleted by itself, because their text is gone. */
      removed: count.optional(),
    })
    .optional(),
})
/** A document at the top of a project, or a folder there and how many it has. */
export type Nearby = { path: string; files?: number }
/** Which documents of a project could teach it something, besides those that it reads already. */
export type NearbyAsk = { op: 'nearby'; id: string }
const names = z.array(z.string().max(48)).min(1).max(maxKeptDrafts)
export const documentRequests = (
  ref: { id: z.ZodString; version: z.ZodNumber },
  client: z.ZodEnum<['claude', 'codex', 'opencode']>,
) =>
  [
    /** Reads new and changed documents, or one file again, and drafts skills. */
    z
      .object({
        op: z.literal('readDocuments'),
        ...ref,
        add: z.array(place).min(1).max(200).optional(),
        file: place.optional(),
        topic: z.string().trim().min(2).max(140).optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('documents'),
        ...ref,
        remove: place.optional(),
        every: Every.optional(),
      })
      .strict(),
    /**
     * Has a client test these drafts in the background. The ones that help are added without
     * another question.
     */
    z.object({ op: z.literal('testDrafts'), ...ref, names, client }).strict(),
    z.object({ op: z.literal('stopTests'), ...ref }).strict(),
    /** Adds drafts without a test, or drops them. */
    z.object({ op: z.literal('documentDraft'), ...ref, names, accept: z.boolean() }).strict(),
  ] as const
