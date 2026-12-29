import type { Skill } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import { names } from '../../lib/clients'
import { learnedLines, skillLabel } from '../../lib/skills'

export function buildDetail(s: Skill, k: string, t: Translator) {
  const b = s.proof,
    ref = b?.refs?.find((r) => r.id === k),
    ex = b?.examples?.find((r) => r.id === k)
  const outcome = (v: number | undefined) => (v == null ? '—' : t(v ? 'map.match' : 'map.mismatch'))
  if (ref) return [ref.id, ref.line]
  if (ex)
    return [
      names[ex.client] + ' · ' + k,
      t('map.measured', {
        expected: ex.expected,
        before: outcome(ex.before),
        after: outcome(ex.after),
      }),
    ]
  switch (k) {
    case 'omitted':
      return [t('map.omitted'), b?.omitted?.join('  ·  ') || t('map.omittedCount')]
    case 'file':
      return [
        s.file || t('map.sourceFile'),
        b?.fileHash ? 'SHA-256 · ' + b.fileHash : t('map.noFingerprint'),
      ]
    case 'rank':
      return ['BM25 · ' + s.description, s.source_trajectories.join('  →  ')]
    case 'train':
      return [t('map.trainTitle'), s.source_trajectories.join('  ·  ')]
    case 'validation':
      return [t('map.validationTitle'), (s.validation ?? []).join('  ·  ')]
    case 'changes':
      return [b?.gate ?? t('map.gate'), s.body]
    case 'sessions':
      return [
        t('map.matchingSessions'),
        [...new Set(b?.examples?.map((r) => names[r.client] + ' · ' + r.expected))].join('  /  ') ||
          t('map.sourceMissing'),
      ]
    default:
      return [
        skillLabel(s, t),
        learnedLines(s).join('\n') || s.body.replace(/^## .+\n/, '').trim(),
      ]
  }
}
