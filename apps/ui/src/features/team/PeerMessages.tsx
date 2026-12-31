import type { AgentTerminal, TeamQuestion } from '@fledgent/contracts'
import { ChevronDown, MessagesSquare } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { marks } from '../terminals/Markdown'
import { useTeam } from './store'

/** Resolve the chat by the exact terminal. A member can work in several chats at once. */
export function peersFor(questions: TeamQuestion[], session: AgentTerminal) {
  const match = questions.find(
    (q) =>
      q.live &&
      q.mode !== 'describe' &&
      q.answers.some(
        (a) =>
          a.session === session.id && a.member === session.member && a.client === session.client,
      ),
  )
  if (!match) return []
  const room = match.parent ?? match.id
  return questions
    .flatMap((q) => {
      if (!q.live || (q.parent ?? q.id) !== room || q.answers.length < 2) return []
      const me = q.answers.find((a) => a.member === session.member && a.client === session.client)
      if (!me || !['working', 'done', 'quiet', 'continued'].includes(me.state)) return []
      return q.answers.flatMap((a) => {
        if (a.member === session.member) return []
        const live = a.state === 'working'
        const text = live ? a.partial : a.state === 'done' ? a.text : undefined
        if (!text || text.trim() === '[[PASS]]') return []
        return [{ id: q.id + '/' + a.member, name: a.name, at: a.at ?? q.at, text, live }]
      })
    })
    .sort((a, b) => Number(b.live) - Number(a.live) || b.at - a.at)
    .slice(0, 24)
}

/** A read-only channel beside the PTY. Streaming bytes never become keystrokes,
 * tool authorizations or additional model turns. Keep the terminal mounted. */
export function PeerMessages({ session }: { session: AgentTerminal }) {
  const { t } = useI18n()
  const { questions } = useTeam(session.agent, true)
  const [expanded, setExpanded] = useState(false)
  const messages = useMemo(() => peersFor(questions, session), [questions, session])
  if (!messages.length) return null
  const liveCount = messages.filter((m) => m.live).length
  const visible = expanded ? messages : messages.slice(0, Math.min(3, liveCount || 1))
  return (
    <section className="teamFeed" aria-label={t('questions.incoming')}>
      <button
        type="button"
        aria-expanded={expanded}
        className="teamFeedToggle"
        onClick={() => setExpanded(!expanded)}
      >
        <MessagesSquare aria-hidden />
        <span>{t('questions.incoming')}</span>
        <span>{messages.length}</span>
        <ChevronDown aria-hidden />
      </button>
      <div className="teamFeedBody scroll">
        {visible.map((entry) => (
          <div key={entry.id} className="teamFeedMessage" aria-busy={entry.live}>
            <b className="teamFeedAuthor">{entry.name}</b>{' '}
            {marks(expanded || entry.text.length < 160 ? entry.text : '…' + entry.text.slice(-156))}
          </div>
        ))}
      </div>
    </section>
  )
}
