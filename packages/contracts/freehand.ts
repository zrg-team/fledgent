import { z } from 'zod'
import type { Agent } from './index'

/** Whether the sessions of an agent get Freehand. They do until the user turns it off. */
export const usesFreehand = (a: Pick<Agent, 'settings'>) => a.settings.freehand !== false

/** One tool of an MCP server, reduced to what a Bash command needs. */
export const RouteTool = z.object({
  name: z.string().min(1).max(256),
  description: z.string().max(300),
  args: z
    .array(z.object({ name: z.string().max(128), type: z.string().max(32), required: z.boolean() }))
    .max(64),
})
export type RouteTool = z.infer<typeof RouteTool>
