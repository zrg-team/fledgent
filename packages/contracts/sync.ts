import { z } from 'zod'

/** What keeps the clients of a project alike. docs/plans/CLIENT-SYNC.md says how. */
export const SyncState = z.object({
  /** All clients use one memory. Missing means that nobody has decided, so they do not. */
  share: z.boolean().optional(),
})
export type SyncState = z.infer<typeof SyncState>
