import type { View } from '@fledgent/contracts'
import type { Translator } from '@fledgent/i18n'
import type { From } from './useGrow'

const kinds = { sessions: ['growRules', 'growSessions'], documents: ['growDocuments'] }

/** Turns a saved change such as "+2 ~1 -0" into words. */
export function changes(detail: string, t: Translator) {
  const [added, updated, removed] = (detail.match(/\d+/g) ?? []).map(Number)
  return [
    added && t('grow.added', { count: added }),
    updated && t('grow.updated', { count: updated }),
    removed && t('grow.removed', { count: removed }),
  ]
    .filter(Boolean)
    .join(' · ')
}
/** The last thing the agent changed by itself. */
export const lastChange = (a: View, from: From) => a.events.find((e) => kinds[from].includes(e.kind))
