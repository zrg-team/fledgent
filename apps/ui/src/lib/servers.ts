import {
  builtins,
  presets,
  type Builtin,
  type Preset,
  type Route,
  type ToolGroup,
} from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import {
  LockKeyhole,
  GitBranch,
  Table2,
  Presentation,
  FileText,
  FileSearch,
  BookOpenText,
  Brain,
  PackageOpen,
  PanelTop,
  Code2,
  Monitor,
  Archive,
  Workflow,
  Database,
  Braces,
  FlaskConical,
  Scissors,
  Waypoints,
  Wrench,
  Globe,
  Server,
  type LucideIcon,
} from 'lucide-react'
import { originLabel } from './clients'

const byTool = new Map<string, Builtin>(builtins.map((x) => [x.tool, x]))
const byId = new Map<string, Preset>(presets.map((x) => [x.id, x]))

export const groups = [...new Set(builtins.map((x) => x.group))]
export const groupIcons: Record<ToolGroup, LucideIcon> = {
  tokens: Scissors,
  graph: Waypoints,
  knowledge: Brain,
  code: Code2,
  docs: BookOpenText,
  packages: PackageOpen,
  infrastructure: Workflow,
  data: Database,
  api: Braces,
  interface: PanelTop,
  testing: FlaskConical,
  utilities: Wrench,
}

export const meta = (r: Route) => byTool.get(r.tool || '')
export const presetOfRoute = (r: Route) => byId.get(r.preset || '')

/** The icon of a built-in tool, or of a server that Fledgent knows. */
export function toolIcon({ tool = '', preset = '' }: { tool?: string; preset?: string }) {
  if (tool === 'git_refs') return GitBranch
  if (tool === 'xlsx_rows') return Table2
  if (tool === 'pptx_slides') return Presentation
  if (tool === 'docx_text') return FileText
  if (tool === 'find_files') return FileSearch
  const group = byTool.get(tool)?.group ?? byId.get(preset)?.group
  return group && groupIcons[group]
}
export function serverIcon(r: Route) {
  if (r.locked) return LockKeyhole
  const known = toolIcon(r)
  if (known) return known
  if (r.name === 'playwright') return PanelTop
  if (r.name === 'github') return Code2
  if (r.origin === 'local') return Monitor
  if (r.name === 'docs') return Archive
  return r.transport === 'http' ? Globe : Server
}

export const describe = (r: Route, t: Translator) => {
  const known = meta(r)
  if (known) return t(`toolAbout.${known.tool}`)
  if (r.preset) return t(`presetAbout.${r.preset}`)
  if (r.description) return r.description
  return t('mcp.configurationOf', {
    source: originLabel(t, r.origin),
    place: r.projectFile || t(r.scope === 'repo' ? 'mcp.currentRepo' : 'mcp.personal'),
  })
}

export const serverTitle = (r: Route, t: Translator) => {
  const known = meta(r)
  return known ? t(`toolName.${known.tool}`) : (presetOfRoute(r)?.title ?? r.name)
}
