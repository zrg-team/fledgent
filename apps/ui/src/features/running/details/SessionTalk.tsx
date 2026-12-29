import type { LiveRun } from '@fledgent/contracts'
import { ArrowUp, LogIn, SquareTerminal } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import type { Ctx } from '../../../app/context'
import { useI18n } from '../../../i18n/I18nProvider'
import { Conversation } from '../../terminals/Conversation'
import { useFind } from '../../terminals/find'
import { FindButton } from '../../terminals/FindButton'
import { Locked } from '../../terminals/Locked'
import { sourceOfRun } from '../../terminals/OwnRunPane'
import { sendTo } from '../../terminals/send'
import type { Source } from '../../terminals/source'
import { titleOf, type Session } from '../model'

/** What was said in a session. It looks as it does in its client, and people can answer from here. */
export function SessionTalk({ ctx, s, run }: { ctx: Ctx; s: Session; run?: LiveRun }) {
  const { t } = useI18n()
  // Fledgent itself has asked this one. Its newest question is the one to read, and nobody can answer.
  const own = run && sourceOfRun(run)
  const from: Source = own ?? { client: s.client, key: s.key ?? '', agent: ctx.a.id }
  const find = useFind(from)
  const button = t('terminals.moveHere')
  return (
    <div className="rnTalk">
      <div className="rnFind">
        <FindButton find={find} />
      </div>
      <Conversation
        from={from}
        works={s.state === 'working' && !s.ended ? s.since : undefined}
        ended={!!s.ended}
        find={find}
        bare={!!run}
      />
      {s.ended || run ? null : !s.terminal ? (
        <Locked client={s.client} hint={t('terminals.locked', { button })}>
          <p>{t('running.elsewhere')}</p>
          <button
            className="btn primary"
            onClick={() =>
              ctx.bringIn({
                client: s.client,
                key: s.key!,
                title: titleOf(s) ?? '',
                dir: ctx.a.root,
              })
            }
          >
            <LogIn />
            {button}
          </button>
        </Locked>
      ) : s.state === 'waiting' ? (
        <footer className="rnAnswer">
          <p>
            <b>{s.doing?.label}</b>
          </p>
          <button className="btn primary" onClick={() => ctx.openTerminal(s.terminal!)}>
            <SquareTerminal />
            {t('running.answer')}
          </button>
        </footer>
      ) : (
        <Say terminal={s.terminal} fail={ctx.fail} />
      )}
    </div>
  )
}

function Say({ terminal, fail }: { terminal: string; fail: Ctx['fail'] }) {
  const { t } = useI18n()
  const [text, write] = useState(''),
    [busy, wait] = useState(false)
  async function send(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || busy) return
    wait(true)
    try {
      await sendTo(terminal, text.trim())
      write('')
    } catch (e) {
      fail(e)
    }
    wait(false)
  }
  return (
    <form className="rnSay" onSubmit={(e) => void send(e)}>
      <input
        value={text}
        aria-label={t('running.say')}
        placeholder={t('running.say')}
        onChange={(e) => write(e.target.value)}
      />
      <button
        className="btn primary"
        aria-label={t('preview.send')}
        data-tip={t('preview.send')}
        disabled={!text.trim() || busy}
      >
        <ArrowUp />
      </button>
    </form>
  )
}
