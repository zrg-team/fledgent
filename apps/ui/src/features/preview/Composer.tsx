import type { AgentTerminal } from '@fledgent/contracts'
import { ArrowUp, Crosshair, SquareTerminal, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { HandoffButton } from '../tasks/HandoffButton'
import { runOf } from '../tasks/runs'
import { RunMenu } from '../terminals/RunFields'
import { Doing } from '../terminals/Doing'
import { Mark as ClientMark } from '../terminals/Mark'
import { moodOf, nameOf } from '../terminals/model'
import { requestText, screens, troubleText, type Device } from './model'
import { useAskAgent } from './useAskAgent'
import type { Review } from './useReview'

/** Asks the agent for a change of what is shown. Places on a page are chosen with a click. */
export function Composer({
  ctx,
  sessions,
  what,
  review,
  device,
  beside,
}: {
  ctx: Ctx
  sessions: AgentTerminal[]
  /** What is shown, in words for the agent. */
  what: string
  review?: Review
  device?: Device
  /** The session is right beside it, so nothing has to be said about that. */
  beside?: boolean
}) {
  const { t } = useI18n()
  const { busy, ask, last, run } = useAskAgent(ctx, ctx.a)
  const [note, write] = useState(''),
    [picked, choose] = useState<string>()
  const list = useRef<HTMLUListElement>(null)
  const marks = review?.marks ?? [],
    troubles = review?.troubles ?? []
  const to =
    sessions.find((x) => x.id === picked) ??
    sessions.find((x) => x.id === last) ??
    // One that asks something can not take a request.
    [...sessions.filter((x) => x.id === ctx.terminals.chosen), ...sessions.toReversed()].find(
      (x) => moodOf(x) !== 'waiting',
    ) ??
    sessions.at(-1)
  const mood = to && moodOf(to)
  // What is typed now would answer the question of the agent.
  const waits = mood === 'waiting'
  const blocked = busy || waits || (!to && run.invalid)
  const empty = !note.trim() && !marks.length

  useEffect(() => {
    list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus()
  }, [marks.length])
  async function send() {
    if (empty || blocked) return
    const width = device && device !== 'desktop' ? screens[device].width : undefined
    if (!(await ask(requestText(t, what, { note, marks, width }), to))) return
    write('')
    review?.clear()
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      // On the page around it, Escape goes back to the map.
      e.stopPropagation()
      review?.pick(false)
    }
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    void send()
  }
  const sendLabel = t(busy ? 'preview.sending' : 'preview.send')
  return (
    <footer className="pvAsk" onKeyDown={keys} data-foot>
      {troubles.length > 0 && (
        <details className="pvTrouble">
          <summary>
            <TriangleAlert />
            {t('preview.troubles', { count: troubles.length })}
          </summary>
          <ul>
            {troubles.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <button
            className="btn small"
            disabled={blocked}
            onClick={() => void ask(troubleText(t, what, troubles), to)}
          >
            {t('preview.fixTroubles')}
          </button>
        </details>
      )}
      {marks.length > 0 && review && (
        <ul className="pvMarks" ref={list}>
          {marks.map((x) => (
            <li key={x.selector}>
              <i>{x.n}</i>
              <code className="cut" title={x.selector}>
                {x.text ? `“${x.text}”` : x.selector}
              </code>
              <input
                value={x.note}
                maxLength={300}
                aria-label={t('preview.noteFor', { n: x.n })}
                placeholder={t('preview.notePlaceholder')}
                onChange={(e) => review.note(x.n, e.target.value)}
              />
              <button
                className="iconBtn small"
                aria-label={t('preview.dropMark', { n: x.n })}
                data-tip={t('preview.dropMark', { n: x.n })}
                onClick={() => review.drop(x.n)}
              >
                <X />
              </button>
            </li>
          ))}
        </ul>
      )}
      {review?.picking && !marks.length && (
        <p className="pvHint" role="status">
          {t('preview.pickHint')}
        </p>
      )}
      <div className="pvLine">
        {review && (
          <button
            className="btn pvPoint"
            aria-label={t('preview.point')}
            aria-pressed={review.picking}
            data-tip={t('preview.point')}
            data-when="icon"
            disabled={!review.ready}
            onClick={() => review.pick(!review.picking)}
          >
            <Crosshair />
            <span>{t('preview.point')}</span>
          </button>
        )}
        <input
          value={note}
          maxLength={1800}
          aria-label={t('preview.ask')}
          placeholder={t(marks.length ? 'preview.askMore' : 'preview.ask')}
          onChange={(e) => write(e.target.value)}
        />
        <button
          className="btn primary"
          aria-label={sendLabel}
          data-tip={sendLabel}
          data-when="icon"
          disabled={empty || blocked}
          onClick={() => void send()}
        >
          <ArrowUp />
          <span>{sendLabel}</span>
        </button>
      </div>
      <div className="pvTo" hidden={beside && !waits}>
        {beside ? (
          <span>{t('preview.answerFirst')}</span>
        ) : to && mood ? (
          <>
            <ClientMark x={to} mood={mood} />
            {sessions.length > 1 ? (
              <select
                aria-label={t('preview.session')}
                value={to.id}
                onChange={(e) => choose(e.target.value)}
              >
                {sessions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {nameOf(x)}
                  </option>
                ))}
              </select>
            ) : (
              <b className="cut">{nameOf(to)}</b>
            )}
            <Doing x={to} mood={mood} />
            {waits && <span>{t('preview.answerFirst')}</span>}
            <HandoffButton id={to.agent} run={runOf(to)} />
            <button className="link" onClick={() => ctx.openTerminal(to.id)}>
              <SquareTerminal />
              {t('terminals.open')}
            </button>
          </>
        ) : (
          <>
            <span>{t('preview.noSession', { client: names[run.client] })}</span>
            <RunMenu run={run} />
          </>
        )}
      </div>
    </footer>
  )
}
