import type { Hit } from '@fledgent/contracts'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { useEvery } from '../../lib/useEvery'
import { useRows } from '../../lib/useRows'
import { useSettled } from '../../lib/useSettled'
import { demo, terminal } from '../../services/api'
import { markerAt, mergeMessages, messageKey, messagesOf } from './messages'
import { nameOfSource, type Source } from './source'

/** Match the maximum number of recent messages returned by terminalFind. */
const recent = 500

type Props = { from: Source; jump: (hit: Hit) => void }

/** A live terminal draws its own screen. Follow just the new log lines and discard tool output. */
export function LiveRail({ from, jump, ended }: Props & { ended: boolean }) {
  const { t } = useI18n()
  const name = nameOfSource(from)
  const settled = useSettled(name, 350)
  const cursor = useRef(0)
  const [messages, setMessages] = useState<Hit[]>([])
  const [partial, setPartial] = useState(false)
  useEvery(settled ? (ended ? 30000 : 2500) : 0, name, async (current) => {
    for (;;) {
      const start = cursor.current
      const page = await terminal.view({ ...from, from: start })
      if (!current()) return
      cursor.current = page.to
      const more = messagesOf(demo ? localizeSample(page.rows, t) : page.rows)
      if (!start || page.from < start) {
        setPartial(page.start > 0)
        setMessages(more.slice(-recent))
      } else if (more.length) {
        setMessages((old) => mergeMessages(old, more).slice(-recent))
      }
      if (!page.more || page.to <= start) return
    }
  })
  return <MessageRail from={from} jump={jump} messages={messages} partial={partial} />
}

/** A short conversation is already complete. Only look up earlier messages for a paged log. */
export function MessageRail({
  from,
  messages,
  partial,
  position,
  jump,
}: Props & { messages: Hit[]; partial: boolean; position?: Hit | number }) {
  const { client, key, task } = from
  const [history, setHistory] = useState<Hit[]>([])
  useEffect(() => {
    if (!partial) return
    let current = true
    const timer = window.setTimeout(async () => {
      try {
        const { hits } = await terminal.find({ client, key, task, text: '', role: 'messages' })
        if (current) setHistory(hits.reverse())
      } catch {
        // The messages in the reader are still available.
      }
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [partial, client, key, task])
  const all = useMemo(
    () => (partial ? mergeMessages(history, messages) : messages),
    [partial, history, messages],
  )
  if (!all.length) return <div className="tmJumps" aria-hidden="true" />
  return <Markers messages={all} at={markerAt(all, position)} jump={jump} />
}

const Markers = memo(function Markers({
  messages,
  at,
  jump,
}: {
  messages: Hit[]
  at: number
  jump: Props['jump']
}) {
  const { t, fmt } = useI18n()
  const keys = useMemo(() => messages.map(messageKey), [messages])
  const list = useRows(keys, () => 16)
  const [over, show] = useState<{ button: HTMLButtonElement; hit: Hit }>()
  const preview = useRef<HTMLDivElement>(null)
  const hit = over?.hit
  const speaker = (h: Hit) => t(
      h.kind === 'ask'
        ? 'terminals.yours'
        : h.kind === 'message'
          ? 'messages.session'
          : 'terminals.said_say',
    )
  useLayoutEffect(() => {
    list.show(keys[at]!, 'near')
  }, [keys[at], at])
  useLayoutEffect(() => {
    const card = preview.current
    if (!card || !over) return
    const { button } = over
    const rail = list.box!
    const container = card.parentElement!
    const place = () => {
      if (!button.isConnected) return show(undefined)
      const box = container.getBoundingClientRect()
      const mark = button.getBoundingClientRect()
      const height = card.offsetHeight
      const top = mark.top - box.top + (mark.height - height) / 2
      card.style.top = Math.max(6, Math.min(top, box.height - height - 6)) + 'px'
    }
    place()
    const sizes = new ResizeObserver(place)
    sizes.observe(container)
    sizes.observe(card)
    rail.addEventListener('scroll', place)
    return () => {
      sizes.disconnect()
      rail.removeEventListener('scroll', place)
    }
  }, [over, messages])
  return (
    <>
      <nav
        className="tmJumps"
        aria-label={t('terminals.jumpTo')}
        ref={list.setBox}
        onMouseLeave={() => show(undefined)}
        onBlur={() => show(undefined)}
      >
        <div ref={list.setList}>
          <div />
          {messages.slice(list.from, list.to).map((h, i) => {
            const index = list.from + i
            return (
              <button
                key={keys[index]}
                data-kind={h.kind}
                aria-label={speaker(h) + ' · ' + h.text}
                aria-current={index === at || undefined}
                tabIndex={index === at ? 0 : -1}
                onMouseEnter={(e) => show({ button: e.currentTarget, hit: h })}
                onFocus={(e) => show({ button: e.currentTarget, hit: h })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && over) {
                    e.stopPropagation()
                    return show(undefined)
                  }
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                  e.preventDefault()
                  const next =
                    e.key === 'ArrowUp'
                      ? e.currentTarget.previousElementSibling
                      : e.currentTarget.nextElementSibling
                  if (next instanceof HTMLButtonElement) next.focus()
                }}
                onClick={() => {
                  show(undefined)
                  jump(h)
                }}
              />
            )
          })}
          <div />
        </div>
      </nav>
      {hit && (
        <div className="tmJumpPreview" role="tooltip" ref={preview}>
          <small>
            <b data-kind={hit.kind}>{speaker(hit)}</b>
            <time>{fmt.moment(hit.at)}</time>
          </small>
          <span className="tmSnippet">{hit.text}</span>
        </div>
      )}
    </>
  )
})
