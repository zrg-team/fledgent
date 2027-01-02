import type { Snapshot } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { CheckCircle2, CircleAlert, CircleHelp, LoaderCircle, X } from 'lucide-react'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { above } from '../../lib/above'
import { leads, type Notice } from './model'

export function NoticeMark({ notice: n }: { notice: Notice }) {
  if (n.started) return <LoaderCircle className="turning" />
  if (n.asks) return <CircleHelp data-asks />
  return n.failed ? <CircleAlert data-failed /> : <CheckCircle2 />
}

/** What stands at the foot of a page has buttons for the next step, so a message does not lie on it. */
function stayAbove(el: HTMLElement) {
  const { left, right, height } = el.getBoundingClientRect(),
    top = innerHeight - parseFloat(getComputedStyle(el).getPropertyValue('--low')) - height
  const tops = [...document.querySelectorAll('[data-foot]')]
    .filter((x) => getComputedStyle(x).visibility === 'visible')
    .map((x) => x.getBoundingClientRect())
    .filter((r) => r.height && r.left < right && r.right > left && r.bottom > top)
    .map((r) => r.top)
  el.style.setProperty('--foot', (tops.length ? innerHeight - Math.min(...tops) : 0) + 'px')
}

/** The newest message, for a moment above the item that keeps it. It waits while the pointer is on it. */
export function Toast({
  db,
  notice: n,
  small,
  hide,
  hold,
  follow,
  showList,
}: {
  db: Snapshot
  notice: Notice
  /** The main menu shows only its icons, so the message stands beside it. */
  small: boolean
  hide: () => void
  /** Stops the clock, or lets it run on. */
  hold: (on: boolean) => void
  follow: (notice: Notice) => void
  showList: () => void
}) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const place = () => stayAbove(box.current!)
    place()
    // The user can go to another page while the message is there.
    const timer = setInterval(place, 300)
    return () => clearInterval(timer)
  }, [])
  const about = db.agents.find((a) => a.id === n.id)?.name,
    why = n.failed && translateText(n.failed, t)
  const act = n.undo
    ? { label: t('notices.undo'), run: () => (hide(), n.undo!()) }
    : n.started
      ? { label: t('notices.details'), run: showList }
      : leads(n) && {
          label: n.open?.label(t) ?? t(n.outcome ? 'notices.result' : 'search.open'),
          run: () => follow(n),
        }
  return createPortal(
    <div
      ref={box}
      className="toast"
      role="status"
      data-small={small}
      data-tone={n.failed ? 'bad' : n.asks ? 'ask' : undefined}
      style={{ '--stays': n.stays + 'ms' } as CSSProperties}
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
    >
      <NoticeMark notice={n} />
      <div>
        <b>{n.say(t)}</b>
        {why && <small className="noticeWhy">{why}</small>}
        {(about || act) && (
          <span>
            <small className="cut">{about}</small>
            {act && (
              <button
                className="link"
                data-chat={n.topic?.startsWith('terminal:chat/') || undefined}
                onClick={act.run}
              >
                {act.label}
              </button>
            )}
          </span>
        )}
      </div>
      <button className="iconBtn small" aria-label={t('common.close')} onClick={hide}>
        <X />
      </button>
    </div>,
    above(),
  )
}
