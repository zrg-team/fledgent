import type { LiveStep, LiveTask } from '@fledgent/contracts'
import {
  AlarmClock,
  Bot,
  Brain,
  Cable,
  CircleHelp,
  FileText,
  Globe,
  GraduationCap,
  Hourglass,
  ListChecks,
  PencilLine,
  Radar,
  Search,
  SquareTerminal,
  Unplug,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export const acts: Record<LiveStep['act'], LucideIcon> = {
  read: FileText,
  edit: PencilLine,
  run: SquareTerminal,
  search: Search,
  web: Globe,
  agent: Bot,
  skill: GraduationCap,
  plan: ListChecks,
  ask: CircleHelp,
  mcp: Cable,
  wait: Hourglass,
  other: Wrench,
}
export const thinking = Brain
export const kinds: Record<LiveTask['kind'], LucideIcon> = {
  agent: Bot,
  question: CircleHelp,
  workflow: Workflow,
  command: SquareTerminal,
  monitor: Radar,
  timer: AlarmClock,
  server: Cable,
  program: Unplug,
}
/** What answers at an address is a website or another server, whatever has started it. */
export const iconOf = (task: Pick<LiveTask, 'kind' | 'port'>) => (task.port ? Globe : kinds[task.kind])
