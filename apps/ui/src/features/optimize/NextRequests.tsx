import type { AgentTerminal } from '@fledgent/contracts'
import { ChevronUp } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { FitRow } from '../../components/FitRow'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { focusTerminal } from '../terminals/focus'
import { moodOf } from '../terminals/model'
import { sendTo } from '../terminals/send'
import { requests } from './requests'

/**
 * The same requests for a session that runs. They rest while it works or asks something. Where
 * they do not fit side by side they open from one button.
 */
export function NextRequests({ ctx, x }: { ctx: Ctx; x: AgentTerminal }) {
  const { t } = useI18n()
  const [sending, wait] = useState(false),
    [open, show] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  const mood = moodOf(x),
    rests = (mood === 'idle' || mood === 'open') && !sending
  async function send(task: string) {
    show(false)
    wait(true)
    try {
      await sendTo(x.id, task)
      focusTerminal()
      await ctx.terminals.refresh()
    } catch (e) {
      ctx.fail(e)
    } finally {
      wait(false)
    }
  }
  const list = (long: boolean) =>
    requests.map(({ id, Icon }) => {
      const task = t(`optimize.task_${id}`)
      return (
        <button
          key={id}
          className={long ? undefined : 'btn small'}
          role={long ? 'menuitem' : undefined}
          title={task}
          disabled={!rests}
          onClick={() => void send(task)}
        >
          <Icon />
          {t(long ? `optimize.do_${id}` : `optimize.short_${id}`)}
        </button>
      )
    })
  return (
    <div className="optimizeNext" role="group" aria-label={t('optimize.ask')}>
      <FitRow
        instead={
          <>
            <button
              ref={more}
              className="btn small"
              aria-haspopup="menu"
              aria-expanded={open}
              disabled={!rests}
              onClick={() => show(!open)}
            >
              {t('optimize.ask')}
              <ChevronUp />
            </button>
            {open && (
              <Popover
                at={more}
                close={() => show(false)}
                label={t('optimize.ask')}
                role="menu"
                name="menu"
              >
                {list(true)}
              </Popover>
            )}
          </>
        }
      >
        {list(false)}
      </FitRow>
    </div>
  )
}
