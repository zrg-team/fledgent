import { z } from 'zod'
import type { Agent, View } from './index'

/**
 * How the MCP servers and skills of a project get into its sessions: when a session needs them, or
 * only those that were turned on for all clients (as before version 0.17.0), or by the client.
 */
export const OnDemand = z.enum(['all', 'chosen', 'off'])
export type OnDemand = z.infer<typeof OnDemand>

/** So many characters may name the skills that a client does not list, each with `skillNameRoom` more. */
export const maxSkillNames = 5000
export const skillNameRoom = 30

/** Whether the sessions of an agent get Freehand Bash. They do until the user turns it off. */
export const usesFreehand = (a: Pick<Agent, 'settings'>) => a.settings.freehand !== false
/** A project from before these were two features goes on as it did. */
export const onDemand = (a: Pick<Agent, 'settings'>): OnDemand =>
  a.settings.onDemand ?? (usesFreehand(a) ? 'chosen' : 'off')
export const loadsOnDemand = (a: Pick<Agent, 'settings'>) => onDemand(a) !== 'off'
/** The servers of a project that nobody can use now, because they only work on demand. */
export const needOnDemand = (a: Pick<View, 'settings' | 'freehand'>) =>
  loadsOnDemand(a) ? [] : (a.freehand?.routes ?? []).filter((r) => r.enabled && r.bound)

/** One tool of an MCP server, reduced to what a Bash command needs. */
export const RouteTool = z.object({
  name: z.string().min(1).max(256),
  description: z.string().max(300),
  readOnlyHint: z.boolean().optional(),
  args: z
    .array(z.object({ name: z.string().max(128), type: z.string().max(32), required: z.boolean() }))
    .max(64),
})
export type RouteTool = z.infer<typeof RouteTool>
