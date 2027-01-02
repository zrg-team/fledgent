import {
  Activity,
  Blocks,
  Brain,
  Cable,
  ChartNoAxesCombined,
  ChartNoAxesColumn,
  Clapperboard,
  FileCheck,
  FileDiff,
  Film,
  FolderTree,
  Frame,
  GraduationCap,
  HardDrive,
  History,
  Images,
  LayoutDashboard,
  ListChecks,
  PenLine,
  ScrollText,
  Settings,
  Sprout,
  SquareTerminal,
  ToggleRight,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import type { AgentPage } from './context'

/** Every page with a tab. Which of them a project has, and in which order, is in `modes.ts`. */
const icons = {
  home: LayoutDashboard,
  running: Activity,
  agentTerminals: SquareTerminal,
  tasks: ListChecks,
  team: UsersRound,
  instructions: ScrollText,
  mcp: Cable,
  skills: GraduationCap,
  results: FileCheck,
  files: FolderTree,
  memory: Brain,
  grown: Sprout,
  features: ToggleRight,
  agentApps: Blocks,
  productivity: ChartNoAxesCombined,
  costs: ChartNoAxesColumn,
  storage: HardDrive,
  artboard: Frame,
  gallery: Images,
  screening: Clapperboard,
  shots: Film,
  draft: PenLine,
  changes: FileDiff,
} satisfies Partial<Record<AgentPage, LucideIcon>>

/** Pages about the agent itself. They open from icons at the top right. */
const tools = {
  log: History,
  settings: Settings,
} satisfies Partial<Record<AgentPage, LucideIcon>>

export type AgentTab = keyof typeof icons
type AgentTool = keyof typeof tools
export type Tab = readonly [AgentTab, LucideIcon]
type GroupName =
  | 'projectActivity'
  | 'collaboration'
  | 'resources'
  | 'enhance'
  | 'projectApps'
  | 'tracking'
export type TabGroup = { name: GroupName; tabs: readonly Tab[] }
export const group = (name: GroupName, ...tabs: AgentTab[]): TabGroup => ({
  name,
  tabs: tabs.map((id) => [id, icons[id]] as const),
})

/** One keyboard sequence, divided visually into related pages. Search uses the same order. */
export const tabGroups: readonly TabGroup[] = [
  group('projectActivity', 'home', 'running', 'agentTerminals'),
  group('collaboration', 'tasks', 'team'),
  group('resources', 'instructions', 'mcp', 'skills', 'results', 'files'),
  group('enhance', 'memory', 'grown', 'features'),
  group('projectApps', 'agentApps'),
  group('tracking', 'productivity', 'costs', 'storage'),
]
export const agentTabs = tabGroups.flatMap((group) => group.tabs)
export const agentTools = Object.entries(tools) as [AgentTool, LucideIcon][]

const isTab = (page: AgentPage): page is AgentTab => page in icons
/** Some pages only open from another one. They have no tab of their own, and a way back to it. */
export const isInner = (page: AgentPage) => !isTab(page) && !(page in tools)
/** Where they open from, when it is not the map. */
const parents: Partial<Record<AgentPage, AgentTab>> = { free: 'features', messages: 'features' }
/** The tab that a page belongs to. The pages about the agent itself have none. */
export const tabOf = (page: AgentPage): AgentTab | undefined =>
  isTab(page) ? page : isInner(page) ? (parents[page] ?? 'home') : undefined

export const panelId = 'agentPanel'
export const tabId = (tab: AgentTab) => 'agentTab-' + tab
