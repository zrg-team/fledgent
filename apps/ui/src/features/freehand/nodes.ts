import type { KeptTask, ReplacedTask } from '@fledgent/contracts'
import {
  AlarmClock,
  Bot,
  Braces,
  ClipboardList,
  FileDiff,
  FileText,
  FileUp,
  GitBranch,
  Globe,
  GraduationCap,
  Image,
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
  /** One server or skill. `back` leads to the list that it was opened from. */
  | { pane: 'server' | 'skill'; key: string; back?: boolean }
  | { pane: 'supplies' | 'own' | 'shell' | 'options' | 'guide' }
export type Open = (selection: Selection) => void

/** The two halves of the map, each for one of the two features. Its card opens the map with it marked. */
export type Half = 'builtin' | 'supplies'
export const isHalf = (name: string): name is Half => name === 'builtin' || name === 'supplies'

/** The name of a node on the map. What belongs to the client is opened from its node. */
export function portOf(sel: Selection) {
  if (sel.pane === 'skill') return 'skills'
  if ('key' in sel) return sel.pane + '-' + sel.key
  if (sel.pane === 'own') return 'own-builtin'
  return sel.pane === 'shell' || sel.pane === 'supplies' ? sel.pane : 'client'
}

export const taskIcons: Record<ReplacedTask, LucideIcon> = {
  files: FileText,
  find: Search,
  commands: SquareTerminal,
  web: Globe,
  worktrees: GitBranch,
}
export const keptIcons: Record<KeptTask, LucideIcon> = {
  read: FileUp,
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
  skills: GraduationCap,
}
