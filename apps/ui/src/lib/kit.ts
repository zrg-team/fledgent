import {
  newDays,
  removable,
  staleDays,
  type CheckId,
  type InstalledSkill,
  type Kit,
  type SkillCheck,
  type Topic,
  type View,
} from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import {
  Bot,
  Cloud,
  Database,
  FileText,
  FlaskConical,
  GitPullRequest,
  Image,
  ListTodo,
  Megaphone,
  Palette,
  PanelsTopLeft,
  Server,
  Shapes,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from 'lucide-react'

export const topicIcons: Record<Topic, LucideIcon> = {
  design: Palette,
  frontend: PanelsTopLeft,
  backend: Server,
  testing: FlaskConical,
  review: GitPullRequest,
  docs: FileText,
  agents: Bot,
  data: Database,
  devops: Cloud,
  security: ShieldCheck,
  mobile: Smartphone,
  marketing: Megaphone,
  media: Image,
  planning: ListTodo,
  other: Shapes,
}

const none: Kit = { at: 0, days: 0, skills: [], removed: [] }
export const kitOf = (a: View): Kit => a.kit ?? none
export const usedHere = (s: InstalledSkill) => (s.use?.here ?? 0) > 0
/** Skills that are worth taking away, with the largest cost first. */
export const suggested = (kit: Kit) =>
  kit.skills.filter((s) => removable.includes(s.advice)).sort((x, y) => y.tokens - x.tokens)
export const tokensOf = (skills: InstalledSkill[]) => skills.reduce((n, s) => n + s.tokens, 0)

/** The most used ones first, then by name. */
export const byUse = (x: InstalledSkill, y: InstalledSkill) =>
  (y.use?.here ?? 0) - (x.use?.here ?? 0) || x.name.localeCompare(y.name)

export function checkText(t: Translator, fmt: Format, { id, state, detail: found = '' }: SkillCheck) {
  const detail = typeof found === 'number' ? fmt.number(found) : found
  // Not every check has all three results, so an unknown pair shows only its state.
  return t.maybe(`skills.${id satisfies CheckId}_${state}`, { detail }) ?? t(`skills.state_${state}`)
}
export function adviceText(t: Translator, s: InstalledSkill, days: number) {
  if (s.kept) return t('skills.keepNote')
  return t.maybe(`skills.why_${s.advice}`, {
    span: days,
    days: s.advice === 'new' ? newDays : staleDays,
  })!
}
/** Installed in a folder. The learned ones are part of the agent and have a place of their own. */
export const folderSkills = (kit: Kit) => kit.skills.filter((s) => s.scope !== 'learned')
