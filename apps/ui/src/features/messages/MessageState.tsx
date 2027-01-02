import type { SessionMessage } from '@fledgent/contracts'
import { toText } from '@fledgent/i18n'
import { Ban, Check, Clock, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import type { AppCtx } from '../../app/context'
import { Confirm } from '../../components/Confirm'
import { useI18n } from '../../i18n/I18nProvider'
import { letters } from '../../services/api'
import { Markdown } from '../terminals/Markdown'
import { sessionOf, titleOf } from './Session'
import { decide, waits } from './store'

/** What an agent wrote. A long text comes only when somebody wants to read it. */
export function MessageText({ m }: { m: SessionMessage }) {
  const { t } = useI18n()
  const [whole, show] = useState<string>()
  return (
    <div className="msText">
      <Markdown text={whole ?? m.text + (m.cut ? '…' : '')} />
      {m.cut && whole === undefined && (
        <button className="msWhole" onClick={() => void letters.text(m.id).then(show)}>
          {t('messages.whole')}
        </button>
      )}
    </div>
  )
}

/** How far a message is, and what the user can do about it. `here`: in the session that gets it. */
export function MessageState({ ctx, m, here }: { ctx: AppCtx; m: SessionMessage; here?: boolean }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [confirm, ask] = useState(false)
  const [problem, report] = useState<ReturnType<typeof toText>>('')
  const recipient = m.why === 'old' && sessionOf(ctx, m.to)
  const restart = recipient && !recipient.ended && recipient.id === m.to.terminal
  const settings = ctx.db.agents.find((a) => a.id === m.agent)?.settings
  async function act(what: () => Promise<unknown>) {
    setBusy(true)
    try {
      await decide(what())
    } catch (e) {
      ctx.fail(e)
    } finally {
      setBusy(false)
    }
  }
  /** One that has ended goes on in a new terminal, and that is where the user wants to be then. */
  const again = () =>
    act(async () => {
      const { terminal } = await letters.again(m.id)
      await ctx.terminals.refresh()
      if (m.why === 'ended') ctx.openTerminal(terminal)
    })
  async function restartAndSend() {
    setBusy(true)
    try {
      const { terminal } = await decide(letters.again(m.id, m.to.terminal))
      await ctx.terminals.refresh()
      ctx.openTerminal(terminal)
      return true
    } catch (e) {
      report(toText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const Sign = m.state === 'delivered' ? Check : waits(m) ? Clock : Ban,
    count = settings?.messageLimit ?? 0,
    mine = here && m.why === 'question'
  const button = (name: string, go: () => void) => (
    <button className="btn small" disabled={busy} onClick={go}>
      {name}
    </button>
  )
  return (
    <div className="msState" data-state={m.state} data-ask={m.why === 'limit' || undefined}>
      <Sign aria-hidden />
      <span>
        {m.why
          ? m.why === 'limit' && !count
            ? t('messages.short_limit')
            : t(mine ? 'messages.why_mine' : `messages.why_${m.why}`, {
                count,
                name: titleOf(ctx, m.from),
              })
          : t(m.state === 'delivered' ? 'messages.delivered' : 'messages.sending')}
      </span>
      <span className="msActs">
        {m.why === 'limit' &&
          count > 0 &&
          button(t('messages.allow', { count }), () => void act(() => letters.allow(m.id)))}
        {m.state === 'failed' &&
          settings?.messages &&
          (restart
            ? recipient.resume || m.to.key
              ? button(t('messages.restart'), () => ask(true))
              : button(t('terminals.open'), () => ctx.openTerminal(m.to.terminal))
            : button(t(m.why === 'ended' ? 'messages.goOn' : 'messages.again'), () => void again()))}
        {confirm && (
          <Confirm
            title={t('messages.restart')}
            action={t('messages.restart')}
            icon={RotateCcw}
            problem={problem}
            run={restartAndSend}
            close={() => ask(false)}
          >
            <p>{t('messages.restartWarning', { name: titleOf(ctx, m.to) })}</p>
          </Confirm>
        )}
        {(m.state === 'waiting' || m.state === 'failed') && (
          <button
            className="iconBtn small"
            data-tip={t('messages.delete')}
            aria-label={t('messages.delete')}
            disabled={busy}
            onClick={() => void act(() => letters.drop(m.id))}
          >
            <X />
          </button>
        )}
      </span>
    </div>
  )
}
