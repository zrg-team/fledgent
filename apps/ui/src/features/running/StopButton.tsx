import type { LiveLoad } from '@fledgent/contracts'
import { Square } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { useActs } from './acts'

/** The next look shows that it has ended. If it does not, people can try again after this time. */
const patience = 6000

/**
 * Ends a program or a session. What ends can not be brought back, so it first says what goes, what stays,
 * and how much the computer gets back.
 */
export function StopButton({
  end,
  name,
  sum,
  ends,
  stays,
  words,
}: {
  end: () => Promise<unknown>
  name: string
  sum?: Pick<LiveLoad, 'count' | 'memory'>
  /** How it ends, when that is not at once. */
  ends?: string
  /** What is not lost by it. */
  stays: string
  /** Shows a word beside the icon. */
  words?: boolean
}) {
  const { t, fmt } = useI18n()
  const acts = useActs()
  const button = useRef<HTMLButtonElement>(null)
  const [asks, ask] = useState(false),
    [busy, wait] = useState(false)
  const label = t('running.stopIt', { name })
  async function stop() {
    ask(false)
    wait(true)
    if (await acts.end(end)) setTimeout(() => wait(false), patience)
    else wait(false)
  }
  return (
    <>
      <button
        ref={button}
        className={words ? 'btn' : 'iconBtn small'}
        data-stop
        data-tip={words ? undefined : label}
        aria-label={words ? undefined : label}
        aria-expanded={asks}
        disabled={busy}
        onClick={() => ask(!asks)}
      >
        <Square />
        {words && t(busy ? 'tidy.stopping' : 'tidy.stop')}
      </button>
      {asks && (
        <Popover at={button} close={() => ask(false)} label={label} align="right" name="rnAskStop">
          <b>{label}</b>
          <p>
            {ends ??
              (sum?.count
                ? t('running.stopEnds', { count: sum.count, memory: fmt.bytes(sum.memory) })
                : t('running.stopPlain'))}{' '}
            {stays}
          </p>
          <div>
            <button className="btn small ghost" onClick={() => ask(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn small danger" onClick={() => void stop()}>
              <Square />
              {t('tidy.stop')}
            </button>
          </div>
        </Popover>
      )}
    </>
  )
}
