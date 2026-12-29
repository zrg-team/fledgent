import { type View, type Skill, type Client, clients } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'

export function usageOf(a: View, skill: Skill) {
  const rows = (a.usage ?? []).filter((r) => r.name === skill.name)
  const direct = rows.filter((r) => r.client === 'cli').reduce((n, r) => n + r.count, 0)
  const reads = rows
    .filter((r) => r.client !== 'cli')
    .reduce((v, r) => v + (r.action === 'read' ? r.count : 0), 0)
  const loaded = rows.reduce((v, r) => v + (r.action === 'loaded' ? r.count : 0), 0)
  return {
    rows,
    reads,
    loaded,
    direct,
  }
}

export function usageLabel({ reads, loaded, direct }: ReturnType<typeof usageOf>, t: Translator) {
  return (
    [
      reads ? t('grown.called', { times: reads }) : '',
      loaded ? t('grown.loaded', { times: loaded }) : '',
      direct ? t('grown.cliRead', { times: direct }) : '',
    ]
      .filter(Boolean)
      .join(' · ') || t('grown.noUsage')
  )
}

export function skillLabel(s: Skill, t: Translator) {
  return s.origin === 'sleep'
    ? t('common.checkCommandChoice')
    : s.body.match(/^##\s+(.+)$/m)?.[1] || s.description
}

/** The description without the name in front of it, which stands above it already. */
export const aboutOf = (description: string, label: string) =>
  description.startsWith(label + ' · ') ? description.slice(label.length + 3) : description

/** What SkillOpt-Sleep added to a skill, without the text around it. */
export function learnedLines(s: Skill) {
  return (
    s.body
      .split('<!-- SKILLOPT-SLEEP:LEARNED START -->')[1]
      ?.split('<!-- SKILLOPT-SLEEP:LEARNED END -->')[0]
      ?.split('\n')
      .filter((line) => /^[-*] /.test(line)) ?? []
  )
}

export function sessionClients(s: Skill) {
  const ids = [...s.source_trajectories, ...(s.validation ?? [])]
  return clients.filter(
    (c) => s.origin === 'sleep' && (cameFrom(ids, c) || s.proof?.examples?.some((e) => e.client === c)),
  )
}

/** The line numbers of the document that a skill was taken from. */
export function sourceLines(s: Skill) {
  return s.source_trajectories
    .map((id) => Number(id.split('#L').at(-1)))
    .sort((x, y) => x - y)
    .join(', ')
}

/** Commands and conventions the agent took from sessions. */
export function habits(a: View) {
  return {
    commands: [...a.policy.checks, ...a.policy.automatic].filter((c) => c.sessions.length),
    rules: a.policy.rules.filter((n) => n.source === 'history'),
  }
}

/** A check command to name in an explanation, one of the repo's own when there is one. */
export const exampleCommand = (a: View) => habits(a).commands[0]?.command ?? 'npm test'

export const cameFrom = (ids: string[], c: Client) => ids.some((id) => id.startsWith(c + '-'))

export function docFile(s: Skill) {
  return s.file || s.source_trajectories.find((t) => /#L\d+$/.test(t))?.replace(/#L\d+$/, '')
}
