import type { Client, Evaluation, InstalledSkill, Skill, TestedSkill, View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { kitOf } from '../../lib/kit'
import { running } from '../../lib/evaluation'
import { docFile, learnedLines, skillLabel, usageOf } from '../../lib/skills'

/** How well something went without and with the skill, from 0 to 1. */
export type Score = { by: 'sessions' | 'client'; before: number; after: number }
export type Grown = {
  s: Skill
  label: string
  fromDocument: boolean
  /** The same skill in the list of installed ones, which holds its grade and its test. */
  kit?: InstalledSkill
  scores: Score[]
  /** A client tests it right now, or as soon as it can. */
  testing?: TestedSkill
  /** Uses by agents. Reads in a terminal are counted apart. */
  used: number
  inTerminal: number
  last: number
}

function scoresOf(s: Skill, kit?: InstalledSkill, run?: Evaluation) {
  const scores: Score[] = []
  if (s.baseline != null && s.candidate != null)
    scores.push({ by: 'sessions', before: s.baseline, after: s.candidate })
  // Without tasks it only repeats the score of the sessions.
  if (kit?.test?.tasks) scores.push({ by: 'client', before: kit.test.without, after: kit.test.with })
  // The list of skills is read a moment after the test that has added this one.
  const at = s.proof?.appliedAt ?? 0,
    added = run?.items.find((i) => i.name === s.name && i.state === 'added')
  if (!kit?.test && added && run && at >= run.since && at <= (run.ended ?? Infinity))
    scores.push({ by: 'client', before: added.before ?? 0, after: added.after ?? 0 })
  return scores
}

/** The approved skills of an agent with everything that is known about each, newest first. */
export function grownOf(a: View, t: Translator): Grown[] {
  const learned = kitOf(a).skills.filter((x) => x.scope === 'learned')
  const at = (g: Grown) => g.s.proof?.appliedAt ?? 0
  const now = running(a, 'documents')?.items ?? []
  return (a.policy.skills ?? [])
    .map((s): Grown => {
      const kit = learned.find((x) => x.name === s.name)
      const { rows, reads, loaded, direct } = usageOf(a, s)
      return {
        s,
        kit,
        label: skillLabel(s, t),
        fromDocument: s.origin === 'resource',
        scores: scoresOf(s, kit, a.evaluation?.documents),
        testing: now.find((i) => i.name === s.name && ['waiting', 'testing'].includes(i.state)),
        used: reads + loaded,
        inTerminal: direct,
        last: Math.max(0, ...rows.filter((r) => r.client !== 'cli').map((r) => r.last)),
      }
    })
    .sort((x, y) => at(y) - at(x))
}

/** Where a skill is from: the name of its file, or the number of sessions. */
export const originOf = ({ s, fromDocument }: Pick<Grown, 's' | 'fromDocument'>, t: Translator) =>
  fromDocument
    ? (docFile(s) ?? t('common.document'))
    : t('common.sessions', { count: s.source_trajectories.length + (s.validation?.length ?? 0) })

/** The held-back sessions with an answer before and after. */
export const measured = (s: Skill) =>
  (s.proof?.examples ?? []).flatMap((e) =>
    e.before == null || e.after == null ? [] : [{ ...e, before: e.before, after: e.after }],
  )

/** What a skill teaches, one rule a line and without the marks of a list. */
export function rulesOf(s: Skill) {
  const learned = learnedLines(s)
  return (learned.length ? learned : s.body.split('\n'))
    .filter((line) => line.trim() && !/^(#|<!--)/.test(line))
    .map((line) => line.replace(/^\s*[-*]\s+/, ''))
}
export const better = (g: Grown) => g.scores.some((x) => x.after > x.before)

/** The node whose details are open. */
export type Selection =
  | { pane: 'skill'; key: string }
  | { pane: 'document'; key: string }
  | { pane: 'client'; key: Client }
  | { pane: 'rules' | 'commands' | 'skills' }
export type Open = (selection: Selection) => void

const ports = { skill: 'skill-', document: 'file-', client: 'client-' }
/** The name of a node on the map. */
export const portOf = (sel: Selection) => ('key' in sel ? ports[sel.pane] + sel.key : sel.pane)
