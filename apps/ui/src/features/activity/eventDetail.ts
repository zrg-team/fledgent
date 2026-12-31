import type { Client, View } from '@fledgent/contracts'
import type { Format, Translator } from '@fledgent/i18n'
import { names } from '../../lib/clients'
import { skillLabel } from '../../lib/skills'
import { appName } from '../apps/model'
import { changes } from '../grow/changes'

type Entry = View['events'][number]
const states = {
  waiting: 'studio.awaiting',
  review: 'grown.draftReady',
  rejected: 'studio.notImproved',
} as const

/**
 * An entry in words. Records of earlier versions stored Vietnamese ones, so both spellings are read.
 * `a` tells what the ids in an entry stand for.
 */
export function eventDetail({ kind, detail }: Entry, t: Translator, fmt: Format, a?: View) {
  const known = a && [...a.pending, ...a.policy.rules, ...a.scan.candidates].find((n) => n.id === detail)
  if (known) return 'text' in known ? known.text : known.command
  if (Object.hasOwn(names, detail)) return names[detail as Client]
  if (detail === 'all') return t('common.allClients')
  const [first, second] = detail.split(' · '),
    count = Number(detail)
  switch (kind) {
    case 'growOn':
    case 'growOff':
      return t(detail === 'sessions' ? 'grow.sessions' : 'grow.documents')
    case 'growRules':
    case 'growSessions':
    case 'growDocuments':
      return changes(detail, t)
    case 'discard':
      return t(detail === 'resource' ? 'grow.documents' : 'grow.sessions')
    case 'useApp':
    case 'dropApp':
      return appName(detail, t)
    case 'instructions':
    case 'memory':
      return t(detail === 'set' ? 'activity.instructionsSet' : 'activity.instructionsCleared')
    case 'sleepAuto':
    case 'autoProfiles':
    case 'syncShare':
    case 'syncAuto':
      return t(detail === 'on' ? 'app.auto_on' : 'app.auto_off')
    case 'scan':
      return t('common.sessions', { count })
    case 'setUp':
    case 'syncKept':
    case 'syncSolve':
    case 'syncUndo':
      return t('activity.mismatches', { count })
    case 'pending':
      return t('grown.toReview', { count })
    case 'schedule':
      return t.maybe('documents.every_' + detail) ?? fmt.duration(count)
    case 'documents':
      return (
        t('documents.files', { count: Number(first) }) +
        ' · ' +
        t('grow.added', { count: Number(second) })
      )
    case 'resource':
      return first + ' · ' + t('common.lines', { count: Number(second) })
    case 'trial': {
      const word = states[second as keyof typeof states]
      const score = detail.match(/([\d.]+) → ([\d.]+)$/)
      return [
        word ? t(word) : second,
        score && fmt.percent(Number(score[1])) + ' → ' + fmt.percent(Number(score[2])),
      ]
        .filter(Boolean)
        .join(' · ')
    }
    case 'serverInstalled':
      return Object.hasOwn(names, second) ? first + ' · ' + names[second as Client] : detail
    case 'route': {
      const route = detail.match(/^(.*) · (on|off|bật|tắt)$/)
      return route
        ? t(/^(on|bật)$/.test(route[2]) ? 'activity.routeOn' : 'activity.routeOff', { name: route[1] })
        : detail
    }
    case 'learn':
      return !detail || detail === 'Gỡ gợi ý tự động' ? t('activity.suggestionsCleared') : detail
    case 'skill':
    case 'removeSkill': {
      const skill = a?.policy.skills?.find((s) => s.name === detail)
      return skill ? skillLabel(skill, t) : detail
    }
  }
  return detail
}
