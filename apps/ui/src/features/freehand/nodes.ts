import type { KeptTask, ReplacedTask } from '@fledgent/contracts'
import {
  AlarmClock,
  Bot,
  Braces,
  ClipboardList,
  FileDiff,
  FileText,
  GitBranch,
  Globe,
  Image,
  Layers3,
  ListChecks,
  MessageCircle,
  PackageOpen,
  Search,
  SquareTerminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

/** The node whose details are open. */
export type Selection =
  | { pane: 'task'; key: ReplacedTask }
  | { pane: 'kept'; key: KeptTask }
  | { pane: 'server'; key: string }
  | { pane: 'shell' | 'options' | 'guide' }
export type Open = (selection: Selection) => void
/** The name of a node on the map. What belongs to the client is opened from its node. */
export const portOf = (sel: Selection) =>
  'key' in sel ? sel.pane + '-' + sel.key : sel.pane === 'shell' ? sel.pane : 'client'

export const taskIcons: Record<ReplacedTask, LucideIcon> = {
  files: FileText,
  find: Search,
  commands: SquareTerminal,
  web: Globe,
  skills: Layers3,
  worktrees: GitBranch,
}
export const keptIcons: Record<KeptTask, LucideIcon> = {
  websearch: Globe,
  agents: Bot,
  ask: MessageCircle,
  plan: ListChecks,
  schedule: AlarmClock,
  findings: ClipboardList,
  loader: PackageOpen,
  extras: Braces,
  image: Image,
  patch: FileDiff,
  helpers: Wrench,
}
