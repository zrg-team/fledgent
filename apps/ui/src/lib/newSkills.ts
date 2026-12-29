import type { Draft, Skill, TestedSkill, View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { running } from './evaluation'
import { docFile, skillLabel } from './skills'

/** A skill from a document on its way to the agent. */
export type Row = {
  name: string
  label: string
  file: string
  skill: Skill
  /** The agent has an older text of the same skill. */
  update: boolean
  /** Still a draft, so it can be tested, added or dropped. */
  draft: boolean
  state: 'new' | Exclude<TestedSkill['state'], 'kept' | 'stopped'>
  step: number
  steps: number
  before?: number
  after?: number
  problem?: TestedSkill['problem']
}

/** Every draft, and what the tests since the last reading have added. The order never changes. */
export function rowsOf(a: View, t: Translator): Row[] {
  const { documents: d, evaluation } = a
  const last = evaluation?.documents,
    now = running(a, 'documents')
  const skills = a.policy.skills ?? []
  const about = (skill: Skill) => ({
    name: skill.name,
    label: skillLabel(skill, t),
    file: docFile(skill) ?? '',
    skill,
    update: skills.some((s) => s.name === skill.name),
  })
  function draft(s: Draft): Row {
    const item = now?.items.find((i) => i.name === s.name)
    const row = { ...about(s), draft: true, step: 0, steps: 0 }
    // Another result belongs to the text that the agent has now.
    if (item && item.state !== 'added' && item.state !== 'kept' && item.state !== 'stopped')
      return { ...row, ...item, state: item.state, label: row.label, file: row.file }
    if (d?.queue?.names.includes(s.name)) return { ...row, state: 'waiting' }
    if (s.test) return { ...row, state: 'same', before: s.test.without, after: s.test.with }
    return { ...row, state: s.problem ? 'failed' : 'new', problem: s.problem }
  }
  const drafts = (d?.drafts ?? []).map(draft)
  const recent = last && (now || last.since >= (d?.at ?? 0)) ? last.items : []
  const added = recent.flatMap((item): Row[] => {
    const skill = item.state === 'added' && skills.find((s) => s.name === item.name)
    if (!skill || drafts.some((r) => r.name === item.name)) return []
    const { before, after, step, steps } = item
    return [{ ...about(skill), update: false, draft: false, state: 'added', before, after, step, steps }]
  })
  return [...drafts, ...added].sort(
    (x, y) => x.file.localeCompare(y.file) || x.label.localeCompare(y.label),
  )
}

/** The rows under the document they come from. */
export function byFile(rows: Row[]) {
  const groups = new Map<string, Row[]>()
  for (const row of rows) groups.set(row.file, [...(groups.get(row.file) ?? []), row])
  return [...groups]
}
/** These wait for a test. The others have a result or are on their way. */
export const open = (row: Row) => row.state === 'new' || row.state === 'failed'
