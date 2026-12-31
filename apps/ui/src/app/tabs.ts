import {
  Activity,
  Blocks,
  Brain,
  Cable,
  ChartNoAxesColumn,
  FileCheck,
  FolderTree,
  GraduationCap,
  Hand,
  HardDrive,
  History,
  LayoutDashboard,
  ListChecks,
  Settings,
  Sprout,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import type { AgentPage } from './context'

/** One keyboard sequence, divided visually into related pages. Search uses the same order. */
export const tabGroups = [
  {
    name: 'projectActivity',
    tabs: [
      ['home', LayoutDashboard],
      ['running', Activity],
      ['agentTerminals', SquareTerminal],
    ],
  },
  {
    name: 'collaboration',
    tabs: [
      ['tasks', ListChecks],
    ],
  },
  {
    name: 'resources',
    tabs: [
      ['results', FileCheck],
      ['files', FolderTree],
    ],
  },
  {
    name: 'enhance',
    tabs: [
      ['memory', Brain],
      ['grown', Sprout],
      ['free', Hand],
    ],
  },
  {
    name: 'integrations',
    tabs: [
      ['skills', GraduationCap],
      ['mcp', Cable],
      ['agentApps', Blocks],
    ],
  },
  {
    name: 'tracking',
    tabs: [
      ['costs', ChartNoAxesColumn],
      ['storage', HardDrive],
    ],
  },
] as const satisfies readonly {
  name: string
  tabs: readonly (readonly [AgentPage, LucideIcon])[]
}[]

/** Pages about the agent itself. They open from icons at the top right. */
const tools = {
  log: History,
  settings: Settings,
} satisfies Partial<Record<AgentPage, LucideIcon>>

type Tab = (typeof tabGroups)[number]['tabs'][number]
export type AgentTab = Tab[0]
type AgentTool = keyof typeof tools
export const agentTabs = tabGroups.flatMap<Tab>((group) => group.tabs)
export const agentTools = Object.entries(tools) as [AgentTool, LucideIcon][]

const tabPages = new Set<AgentPage>(agentTabs.map(([id]) => id))
const isTab = (page: AgentPage): page is AgentTab => tabPages.has(page)
/** Some pages only open from the map. They have no tab of their own, and a way back to it. */
export const isInner = (page: AgentPage) => !isTab(page) && !(page in tools)
/** The tab that a page belongs to. The pages about the agent itself have none. */
export const tabOf = (page: AgentPage) => (isTab(page) ? page : isInner(page) ? 'home' : undefined)

export const panelId = 'agentPanel'
export const tabId = (tab: AgentTab) => 'agentTab-' + tab
