import {
  Activity,
  Blocks,
  Brain,
  Cable,
  ChartNoAxesColumn,
  FileCheck,
  GraduationCap,
  Hand,
  HardDrive,
  History,
  LayoutDashboard,
  Settings,
  Sprout,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react'
import type { AgentPage } from './context'

/** The tabs below the name of the agent. They are one flat row: every page is one click away. */
const strip = {
  home: LayoutDashboard,
  agentTerminals: SquareTerminal,
  running: Activity,
  results: FileCheck,
  memory: Brain,
  grown: Sprout,
  free: Hand,
  skills: GraduationCap,
  mcp: Cable,
  agentApps: Blocks,
  costs: ChartNoAxesColumn,
  storage: HardDrive,
} satisfies Partial<Record<AgentPage, LucideIcon>>
/** Pages about the agent itself. They open from icons at the top right. */
const tools = {
  log: History,
  settings: Settings,
} satisfies Partial<Record<AgentPage, LucideIcon>>

export type AgentTab = keyof typeof strip
type AgentTool = keyof typeof tools
export const agentTabs = Object.entries(strip) as [AgentTab, LucideIcon][]
export const agentTools = Object.entries(tools) as [AgentTool, LucideIcon][]

const isTab = (page: AgentPage): page is AgentTab => page in strip
/** Some pages only open from the map. They have no tab of their own, and a way back to it. */
export const isInner = (page: AgentPage) => !isTab(page) && !(page in tools)
/** The tab that a page belongs to. The pages about the agent itself have none. */
export const tabOf = (page: AgentPage) => (isTab(page) ? page : isInner(page) ? 'home' : undefined)

export const panelId = 'agentPanel'
export const tabId = (tab: AgentTab) => 'agentTab-' + tab
