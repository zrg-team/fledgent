import type { AgentTerminal } from '@fledgent/contracts'
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, Mails, PowerOff } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { Ago } from '../terminals/SessionRow'
import { MessageState, MessageText } from './MessageState'
import { SessionLink } from './Session'
import { asks, isSession, useMessages, waits } from './store'

type Props = { ctx: AppCtx; x: AgentTerminal }
const placeOf = (x: AgentTerminal) => ({ terminal: x.id, client: x.client, key: x.resume })

/**
 * What a session has sent and got, above its terminal. What the client draws for a message is its own,
 * so the way to the other session and everything that waits stand here. It is one line until somebody
 * opens it, or until the user has to decide.
 */
export function MessageStrip({ ctx, x }: Props) {
  const { t } = useI18n()
  const { list } = useMessages(x.agent)
  const [open, setOpen] = useState(false)
  const me = placeOf(x),
    view = ctx.db.agents.find((a) => a.id === x.agent)
  // One that its sender may not send yet has not reached anybody.
  const own = list.filter((m) => isSession(m.from, me) || (isSession(m.to, me) && !asks(m)))
  const ask = own.find(asks),
    m = ask ?? own.find(waits) ?? own[0]
  if (!m || !view) return null
  const sent = isSession(m.from, me),
    Way = sent ? ArrowUpRight : ArrowDownLeft
  return (
    <section className="msStrip" aria-label={t('messages.name')} data-ask={!!ask || undefined}>
      <header>
        <Mails aria-hidden />
        {open || ask ? (
          <b className="msPeek">{t('messages.name')}</b>
        ) : (
          <>
            <Way className="msWay" aria-label={t(sent ? 'messages.to' : 'messages.from')} />
            <SessionLink ctx={ctx} of={sent ? m.to : m.from} agent={x.agent} />
            <span className="msPeek cut">{m.text.replaceAll('`', '')}</span>
            {m.why && (
              <em>
                {t(m.why === 'question' && !sent ? 'messages.short_mine' : `messages.short_${m.why}`)}
              </em>
            )}
          </>
        )}
        {view.settings.messages && (
          <button
            className="iconBtn small"
            data-tip={t('messages.stop')}
            aria-label={t('messages.stop')}
            onClick={() =>
              void ctx.submit({ op: 'messages', id: view.id, version: view.version, enabled: false })
            }
          >
            <PowerOff />
          </button>
        )}
        <button className="msFold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t('messages.count', { count: own.length })}
          <ChevronDown aria-hidden />
        </button>
      </header>
      {(open || ask) && (
        <ul className="msList scroll">
          {(open ? own : [m]).map((m) => {
            const sent = isSession(m.from, me),
              Way = sent ? ArrowUpRight : ArrowDownLeft
            return (
              <li key={m.id}>
                <div className="msHead">
                  <Way className="msWay" aria-label={t(sent ? 'messages.to' : 'messages.from')} />
                  <SessionLink
                    {...{ ctx, agent: x.agent }}
                    of={sent ? m.to : m.from}
                    // It is not there before it has arrived.
                    m={!sent || m.state === 'delivered' ? m : undefined}
                  />
                  <Ago since={m.at} />
                </div>
                <MessageText m={m} />
                {(sent || m.state !== 'delivered') && <MessageState ctx={ctx} m={m} here={!sent} />}
              </li>
            )
          })}
          {open && (
            <li>
              <button className="msAll" onClick={() => ctx.openMessages(x.agent)}>
                {t('messages.all')}
                <ChevronRight aria-hidden />
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}

/** In the list of sessions: messages that wait for this one, or that it may not send yet. */
export function WaitingMessages({ x }: { x: AgentTerminal }) {
  const { t } = useI18n()
  const all = useMessages().list.filter(waits),
    me = placeOf(x)
  const ask = all.some((m) => asks(m) && isSession(m.from, me)),
    count = all.filter((m) => !asks(m) && isSession(m.to, me)).length
  if (!ask && !count) return null
  return (
    <span
      className="slFact msFact"
      data-fixed
      data-ask={ask || undefined}
      title={ask ? t('messages.atLimit', { count: 1 }) : t('messages.waitingHere', { count })}
    >
      <Mails />
      {ask ? t('messages.short_limit') : count}
    </span>
  )
}
