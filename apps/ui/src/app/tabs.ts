import {
  Activity,
  Blocks,
  Brain,
  Cable,
  ChartNoAxesCombined,
  ChartNoAxesColumn,
  FileCheck,
  FolderTree,
  GraduationCap,
  HardDrive,
  History,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  Settings,
  Sprout,
  SquareTerminal,
  ToggleRight,
  UsersRound,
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
      ['team', UsersRound],
    ],
  },
  {
    name: 'resources',
    tabs: [
      ['instructions', ScrollText],
      ['mcp', Cable],
      ['skills', GraduationCap],
      ['results', FileCheck],
      ['files', FolderTree],
    ],
  },
  {
    name: 'enhance',
    tabs: [
      ['memory', Brain],
      ['grown', Sprout],
      ['features', ToggleRight],
    ],
  },
  {
    name: 'projectApps',
    tabs: [['agentApps', Blocks]],
  },
  {
    name: 'tracking',
    tabs: [
      ['productivity', ChartNoAxesCombined],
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
/** Some pages only open from another one. They have no tab of their own, and a way back to it. */
export const isInner = (page: AgentPage) => !isTab(page) && !(page in tools)
/** Where they open from, when it is not the map. */
const parents: Partial<Record<AgentPage, AgentTab>> = { free: 'features', messages: 'features' }
/** The tab that a page belongs to. The pages about the agent itself have none. */
export const tabOf = (page: AgentPage): AgentTab | undefined =>
  isTab(page) ? page : isInner(page) ? (parents[page] ?? 'home') : undefined

export const panelId = 'agentPanel'
export const tabId = (tab: AgentTab) => 'agentTab-' + tab
