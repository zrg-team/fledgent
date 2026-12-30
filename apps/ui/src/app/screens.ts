import type { ComponentType } from 'react'
import { Activity } from '../features/activity/Activity'
import { AgentCosts } from '../features/costs/AgentCosts'
import { Documents } from '../features/documents/Documents'
import { Inbox } from '../features/inbox/Inbox'
import { Library } from '../features/library/Library'
import { Mcp } from '../features/mcp/Mcp'
import { Settings } from '../features/settings/Settings'
import { Skills } from '../features/skills/Skills'
import { Studio } from '../features/studio/Studio'
import { part } from '../lib/part'
import type { AgentPage, Ctx } from './context'

// The moving pictures of the apps are large.
const AgentApps = part(() => import('../features/apps/AgentApps').then((m) => m.AgentApps), 'agentApps')
const AgentStorage = part(
  () => import('../features/storage/AgentStorage').then((m) => m.AgentStorage),
  'storage',
)

/** Pages that scroll in a frame. The maps fill the window instead. */
export type FramedPage = Exclude<
  AgentPage,
  'home' | 'agentTerminals' | 'running' | 'tasks' | 'results' | 'files' | 'memory' | 'grown' | 'free'
>
export const screens: Record<FramedPage, ComponentType<{ ctx: Ctx }>> = {
  inbox: Inbox,
  studio: Studio,
  documents: Documents,
  library: Library,
  skills: Skills,
  mcp: Mcp,
  agentApps: AgentApps,
  costs: AgentCosts,
  storage: AgentStorage,
  log: Activity,
  settings: Settings,
}
