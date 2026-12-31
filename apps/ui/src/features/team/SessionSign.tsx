import { Activity, MessageCircleQuestionMark, SquareTerminal } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { goesOn, works, type MemberSession } from './sessions'

/** How a session is doing. One that is over has no sign, only its place. `label` says it in words. */
export function SessionSign({ s, label }: { s: MemberSession; label?: string }) {
  if (!goesOn(s)) return <i />
  const Sign = s.mood === 'waiting' ? MessageCircleQuestionMark : works(s) ? Activity : SquareTerminal
  return <Sign aria-label={label} role={label && 'img'} />
}

/** The words of the line that leads to all sessions. It says when some that need the user are only there. */
export function AllSessions({ total, asks }: { total: number; asks: number }) {
  const { t } = useI18n()
  return (
    <span className="cut">
      {t('team.allSessions', { count: total })}
      {asks > 0 && <span data-tone="ask"> · {t('terminals.count_waiting', { count: asks })}</span>}
    </span>
  )
}
