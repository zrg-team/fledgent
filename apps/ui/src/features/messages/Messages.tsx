import type { SessionMessage } from '@fledgent/contracts'
import { ArrowLeftRight, ArrowRight, Clock, Mails } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Fact, PageBar } from '../../components/PageBar'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { letters } from '../../services/api'
import { useFeatures } from '../features/useFeatures'
import { Ago } from '../terminals/SessionRow'
import { MessageState, MessageText } from './MessageState'
import { sayOf, SessionLink, Who } from './Session'
import { asks, talksOf, useMessages, waits, type Talk } from './store'

const limits = [5, 10, 20, 50]

/** Everything that the sessions of a project have written to each other, and the rules for it. */
export function Messages({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const feature = useFeatures(ctx).find((f) => f.id === 'messages')!
  const { list: newest, more, loaded } = useMessages(a.id)
  const [old, setOld] = useState<{ list: SessionMessage[]; more: boolean }>()
  const [chosen, choose] = useState('')
  const list = useMemo(() => {
    const known = new Set(newest.map((m) => m.id))
    return [...newest, ...(old?.list ?? []).filter((m) => !known.has(m.id))]
  }, [newest, old])
  const talks = useMemo(() => talksOf(list), [list])
  const talk = talks.find((x) => x.id === chosen) ?? talks.find((x) => x.asks) ?? talks[0]
  const waiting = list.filter(waits).length,
    most = a.settings.messageLimit
  async function older() {
    // Those that wait are in the first answer, however old they are.
    const at = Math.min(...(old?.list ?? newest.filter((m) => !waits(m))).map((m) => m.at))
    try {
      const page = await letters.list({ agent: a.id, before: at })
      setOld((old) => ({ list: [...(old?.list ?? []), ...(page.messages ?? [])], more: !!page.more }))
    } catch (e) {
      ctx.fail(e)
    }
  }
  const name = (x: Talk) => x.ends.map((end) => sayOf(ctx, end)).join(' – ')
  return (
    <div className="msPage">
      <PageBar
        facts={
          list.length > 0 && (
            <>
              <Fact>{t('messages.count', { count: list.length })}</Fact>
              {waiting > 0 && <Fact>{t('messages.waiting', { count: waiting })}</Fact>}
            </>
          )
        }
      >
        <label className="barSwitch" title={t('messages.limitHint')}>
          {t('messages.limit')}
          <select
            value={most ?? ''}
            onChange={(e) => void ctx.send({ op: 'messageLimit', most: Number(e.target.value) || null })}
          >
            <option value="">{t('messages.noLimit')}</option>
            {[...new Set([...limits, ...(most ? [most] : [])])]
              .sort((a, b) => a - b)
              .map((count) => (
                <option key={count} value={count}>
                  {t('messages.limitOf', { count })}
                </option>
              ))}
          </select>
        </label>
        <label className="barSwitch">
          <Toggle
            label={feature.name}
            on={!!feature.on}
            disabled={feature.busy}
            flip={() => feature.set(!feature.on)}
          />
        </label>
      </PageBar>
      {talk ? (
        <>
          <nav className="msTalks scroll" aria-label={t('messages.conversations')}>
            {talks.map((x) => (
              <button key={x.id} aria-current={x === talk || undefined} onClick={() => choose(x.id)}>
                {x.ends.map((end, i) => (
                  <span key={i} className="msEnd">
                    <Who ctx={ctx} of={end} agent={a.id} />
                  </span>
                ))}
                <span className="msTalkFacts">
                  <Ago since={x.last} />
                  {x.waiting > 0 && (
                    <span
                      data-ask={x.asks || undefined}
                      title={
                        x.asks ? t('messages.short_limit') : t('messages.waiting', { count: x.waiting })
                      }
                    >
                      <Clock aria-hidden />
                      {x.waiting}
                    </span>
                  )}
                </span>
              </button>
            ))}
            {(old ? old.more : more) && (
              <button className="msOlder" onClick={() => void older()}>
                {t('messages.older')}
              </button>
            )}
          </nav>
          <section className="msTalk" aria-label={name(talk)}>
            <select
              className="msPick"
              aria-label={t('messages.conversations')}
              value={talk.id}
              onChange={(e) => choose(e.target.value)}
            >
              {talks.map((x) => (
                <option key={x.id} value={x.id}>
                  {name(x)}
                </option>
              ))}
            </select>
            <header>
              <SessionLink ctx={ctx} of={talk.ends[0]} agent={a.id} />
              <ArrowLeftRight className="msWay" aria-hidden />
              <SessionLink ctx={ctx} of={talk.ends[1]} agent={a.id} />
            </header>
            <Said key={talk.id} ctx={ctx} talk={talk} />
          </section>
        </>
      ) : (
        loaded && (
          <div className="msNone">
            <Mails aria-hidden />
            <h2>{t(feature.on ? 'messages.none' : 'messages.offTitle')}</h2>
            <p>{feature.on ? t('messages.how') : feature.about}</p>
            <p>{t('messages.onlyHere')}</p>
            {!feature.on && (
              <button className="btn primary" disabled={feature.busy} onClick={() => feature.set(true)}>
                {t('messages.turnOn')}
              </button>
            )}
          </div>
        )
      )}
    </div>
  )
}

/** One conversation, with one session at each side. It stays at its end while the reader is there. */
function Said({ ctx, talk }: { ctx: Ctx; talk: Talk }) {
  const { t } = useI18n()
  const box = useRef<HTMLUListElement>(null),
    low = useRef(true)
  useLayoutEffect(() => {
    if (low.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [talk])
  const first = talk.list[0]!.from
  return (
    <ul
      className="msSaid scroll"
      ref={box}
      onScroll={({ currentTarget: x }) =>
        (low.current = x.scrollHeight - x.scrollTop - x.clientHeight < 40)
      }
    >
      {talk.list.map((m) => {
        const begun = m.from.terminal === first.terminal || (!!first.key && m.from.key === first.key)
        return (
          <li key={m.id} data-side={begun ? 'left' : 'right'} data-ask={asks(m) || undefined}>
            <div className="msHead">
              <SessionLink ctx={ctx} of={m.from} agent={m.agent} m={m} />
              <ArrowRight className="msWay" aria-label={t('messages.to')} />
              <SessionLink ctx={ctx} of={m.to} agent={m.agent} m={m} />
              <Ago since={m.at} />
            </div>
            <MessageText m={m} />
            {m.state !== 'delivered' && <MessageState ctx={ctx} m={m} />}
          </li>
        )
      })}
    </ul>
  )
}
