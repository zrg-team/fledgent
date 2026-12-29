import { ChevronDown } from 'lucide-react'
import { type ReactNode, useSyncExternalStore } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { Counts } from './list'

/** The parts of the list that the user has closed: a project, or a part of the page of one. */
const place = 'fledgent.closedSessions'
let closed: ReadonlySet<string> = new Set(read())
const listeners = new Set<() => void>()

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(place) ?? '[]')
    return Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
/** Opens or closes a part of the list. It stays like this at the next start. */
export function fold(id: string, open: boolean) {
  if (open !== closed.has(id)) return
  const next = new Set(closed)
  if (open) next.delete(id)
  else next.add(id)
  closed = next
  try {
    localStorage.setItem(place, JSON.stringify([...next]))
  } catch {
    // Then it only holds until the window closes.
  }
  for (const tell of listeners) tell()
}
function follow(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export const useClosed = () => useSyncExternalStore(follow, () => closed)

/** The name of a part of the list. A click closes it, and then it says how its sessions are doing. */
export function FoldTitle({
  id,
  open,
  holds,
  fixed,
  counts,
  children,
}: {
  id: string
  open: boolean
  /** The session on the page is in this part, and cannot be seen. */
  holds: boolean
  /** It stays open, whatever the user has closed. */
  fixed: boolean
  /** How its sessions are doing. */
  counts: Counts
  children: ReactNode
}) {
  const { t } = useI18n()
  return (
    <h2>
      <button
        className="tmFold"
        aria-expanded={open}
        data-holds={holds}
        disabled={fixed}
        title={fixed ? undefined : t(open ? 'terminals.fold' : 'terminals.unfold')}
        onClick={() => fold(id, !open)}
      >
        <ChevronDown />
        {children}
        {!open && <CountBadge counts={counts} />}
      </button>
    </h2>
  )
}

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
