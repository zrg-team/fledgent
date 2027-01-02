import type { ComponentType } from 'react'
import { AgentCosts } from '../features/costs/AgentCosts'
import { Documents } from '../features/documents/Documents'
import { Inbox } from '../features/inbox/Inbox'
import { Library } from '../features/library/Library'
import { Mcp } from '../features/mcp/Mcp'
import { Skills } from '../features/skills/Skills'
import { part, warm } from '../lib/part'
import type { AgentPage, Ctx } from './context'

// The moving pictures of the apps are large.
const AgentApps = part(() => import('../features/apps/AgentApps').then((m) => m.AgentApps), 'agentApps')
const AgentProductivity = part(
  () => import('../features/productivity/Productivity').then((m) => m.AgentProductivity),
  'productivity',
)
const AgentStorage = part(
  () => import('../features/storage/AgentStorage').then((m) => m.AgentStorage),
  'storage',
)
// The next click there often opens the page of one of them.
const Features = part(
  () => import('../features/features/Features').then((m) => m.Features),
  'features',
  () => warm('free'),
)
// Few visits lead to these, and the first page is there sooner without them.
const Instructions = part(
  () => import('../features/instructions/Instructions').then((m) => m.Instructions),
  'instructions',
)
const Settings = part(() => import('../features/settings/Settings').then((m) => m.Settings), 'settings')
const Activity = part(() => import('../features/activity/Activity').then((m) => m.Activity), 'log')
const Studio = part(() => import('../features/studio/Studio').then((m) => m.Studio), 'studio')

/** Pages that scroll in a frame. The maps fill the window instead. */
export type FramedPage = Exclude<
  AgentPage,
  | 'home'
  | 'agentTerminals'
  | 'running'
  | 'tasks'
  | 'team'
  | 'results'
  | 'files'
  | 'memory'
  | 'grown'
  | 'free'
  | 'messages'
  | 'artboard'
  | 'gallery'
  | 'screening'
  | 'shots'
  | 'draft'
  | 'changes'
>
export const screens: Record<FramedPage, ComponentType<{ ctx: Ctx }>> = {
  inbox: Inbox,
  studio: Studio,
  documents: Documents,
  library: Library,
  skills: Skills,
  instructions: Instructions,
  mcp: Mcp,
  features: Features,
  agentApps: AgentApps,
  productivity: AgentProductivity,
  costs: AgentCosts,
  storage: AgentStorage,
  log: Activity,
  settings: Settings,
}
