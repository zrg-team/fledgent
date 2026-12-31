import { useSyncExternalStore } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { Counts } from './list'

/** Older days start closed, so remember which ones the user explicitly opened, too. */
const place = 'fledgent.closedSessions'
const days = 'fledgent.openSessionDays'
let folds = { closed: new Set(read(place)), openDays: new Set(read(days)) }
const listeners = new Set<() => void>()

function read(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
/** Opens or closes a part of the list. It stays like this at the next start. */
export function fold(id: string, open: boolean) {
  const day = id.startsWith('day:')
  if (open !== folds.closed.has(id) && (!day || open === folds.openDays.has(id))) return
  const closed = new Set(folds.closed)
  if (open) closed.delete(id)
  else closed.add(id)
  const openDays = new Set(folds.openDays)
  if (day && open) openDays.add(id)
  else openDays.delete(id)
  folds = { closed, openDays }
  try {
    localStorage.setItem(place, JSON.stringify([...closed]))
    if (day) localStorage.setItem(days, JSON.stringify([...openDays]))
  } catch {
    // Then it only holds until the window closes.
  }
  for (const tell of listeners) tell()
}
function follow(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export const useFolds = () => useSyncExternalStore(follow, () => folds)

/** How many sessions there are. Its color says whether one of them needs the user, or works. */
export function CountBadge({ counts: { all, waiting, working } }: { counts: Counts }) {
  const { t } = useI18n()
  if (!all) return null
  const says = [
    t('common.sessions', { count: all }),
    waiting > 0 && t('terminals.count_waiting', { count: waiting }),
    working > 0 && t('terminals.count_working', { count: working }),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <em
      className="count"
      data-tone={waiting ? 'ask' : working ? 'live' : undefined}
      title={says}
      aria-label={says}
    >
      {all}
    </em>
  )
}
