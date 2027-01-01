import { MessageCircleQuestion } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { lineOf } from '../running/asks/model'
import type { Pending } from './taskSessions'
import { openSource } from './work'

export function reply(ctx: Ctx, { session, source }: Pending) {
  if (session) ctx.go('running', 'question/' + session.id)
  else openSource(ctx, source)
}

/** Go straight to the client's question. A client may report only that it needs the user. */
export function TaskQuestions({ ctx, pending }: { ctx: Ctx; pending: Pending[] }) {
  const { t } = useI18n()
  return pending.map((item) => {
    const { source, session } = item
    const text = (session?.asks && lineOf(session.asks)) || source.title
    return (
      <button
        key={source.id}
        className="ftQuestion"
        onClick={() => reply(ctx, item)}
        title={names[source.client] + ' · ' + source.title}
      >
        <MessageCircleQuestion />
        <span>{text}</span>
        <b>{t('tasks.reply')}</b>
      </button>
    )
  })
}
