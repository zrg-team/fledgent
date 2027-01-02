import type { LiveAnswer, LiveAsks, LiveChoice } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { ArrowUpRight, MessagesSquare } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { Markdown } from '../../terminals/Markdown'
import { useActs } from '../acts'
import {
  answersOf,
  canAnswer,
  canSend,
  doneOf,
  draftOf,
  keepDraft,
  type Asker,
  type Draft,
} from './model'

/** What a session asks, and the place to answer it. The texts are those of its agent and client. */
export function AskForm({
  s,
  done,
  talk,
}: {
  s: Asker
  done: (ask: string) => void
  /** Opens everything that was said before. */
  talk?: () => void
}) {
  const { answer, openSession, fail } = useActs()
  return (
    <AnswerForm
      asks={s.asks}
      terminal={!!s.terminal}
      answer={canAnswer(s) ? (answers) => answer(s, s.asks.id, answers) : undefined}
      done={done}
      fail={fail}
      openSession={() => openSession(s)}
      talk={talk}
    />
  )
}

/** Shared with Sessions, where the terminal is already open. */
export function AnswerForm({
  asks,
  terminal,
  answer,
  done,
  fail,
  openSession,
  talk,
}: {
  asks: LiveAsks
  terminal: boolean
  answer?: (answers: LiveAnswer[]) => Promise<unknown>
  done: (ask: string) => void
  fail: (error: unknown) => void
  openSession?: () => void
  talk?: () => void
}) {
  const { t } = useI18n()
  const [draft, write] = useState(() => draftOf(asks))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Text>()
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const can = !!answer
  const many = asks.questions.length > 1
  const ready = can && !busy && canSend(asks, draft)
  function change(i: number, next: Draft) {
    const all = draft.map((x, at) => (at === i ? next : x))
    keepDraft(asks.id, all)
    write(all)
  }
  async function send() {
    if (!ready || !answer) return
    setBusy(true)
    setProblem(undefined)
    try {
      await answer(answersOf(draft))
      done(asks.id)
    } catch (e) {
      if (!here.current) return fail(e)
      setProblem(toText(e))
      setBusy(false)
    }
  }
  return (
    <form
      className="askForm"
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <div className="askBody" tabIndex={-1}>
        {asks.about && <p className="askAbout">{asks.about}</p>}
        {asks.text &&
          (asks.kind === 'plan' ? (
            <div className="askPlan memText">
              <Markdown text={asks.text} />
            </div>
          ) : (
            <pre className="askText" tabIndex={0}>
              {asks.text}
            </pre>
          ))}
        {asks.questions.map((q, i) => (
          <Question
            key={i}
            q={q}
            draft={draft[i]}
            change={(next) => change(i, next)}
            fixed={!can || busy}
            plain={!can}
            words={asks.kind}
            send={() => void send()}
          />
        ))}
        {asks.message && <p className="askAbout">{t('running.askMessage')}</p>}
        {!can && <p className="askAbout">{t(terminal ? 'running.askScreen' : 'running.askThere')}</p>}
      </div>
      {problem && (
        <p className="askProblem" role="alert">
          {translateText(problem, t)}
        </p>
      )}
      <footer>
        {talk && (
          <button type="button" className="link" onClick={talk}>
            <MessagesSquare />
            {t(terminal ? 'work.session' : 'running.askTalk')}
          </button>
        )}
        {can && many && !problem && (
          <small>{t('running.askDone', { done: doneOf(draft), of: draft.length })}</small>
        )}
        {openSession && (!can || problem) && (
          <button
            type="button"
            className={can ? 'btn small' : 'btn small primary'}
            onClick={openSession}
          >
            {t('running.openInSessions')}
            <ArrowUpRight />
          </button>
        )}
        {can && (
          <button className="btn small primary" disabled={!ready}>
            {t(busy ? 'running.askSending' : 'running.answer')}
          </button>
        )}
      </footer>
    </form>
  )
}

function Question({
  q,
  draft,
  change,
  fixed,
  plain,
  words,
  send,
}: {
  q: LiveChoice
  draft: Draft
  change: (next: Draft) => void
  fixed: boolean
  /** It can only be read here. */
  plain: boolean
  words: Asker['asks']['kind']
  send: () => void
}) {
  const { t } = useI18n()
  const name = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const { picks, own, text } = draft
  const type = q.many ? 'checkbox' : 'radio'
  /** In a list for one answer, the own words take the place of an option. */
  const useOwn = (own: boolean) => change({ ...draft, own, picks: q.many ? picks : own ? [] : picks })
  const pick = (i: number) =>
    change(
      q.many
        ? { ...draft, picks: picks.includes(i) ? picks.filter((x) => x !== i) : [...picks, i] }
        : { ...draft, picks: [i], own: false },
    )
  const label = t(`running.askOwn_${words}`)
  return (
    <fieldset disabled={fixed} className="askQuestion">
      <legend>
        {q.header && <small>{q.header}</small>}
        <span>{q.text}</span>
        {q.many && !plain && <small>{t('running.askMany')}</small>}
      </legend>
      {q.options.map((o, i) => (
        <label key={i} className="askPick" data-on={picks.includes(i)} data-plain={plain}>
          {!plain && (
            <input type={type} name={name} checked={picks.includes(i)} onChange={() => pick(i)} />
          )}
          <span>
            <span>{o.label}</span>
            {o.about && <small>{o.about}</small>}
          </span>
        </label>
      ))}
      {q.own && !plain && (
        <div className="askPick askOwn" data-on={own && !!q.options.length}>
          {q.options.length > 0 && (
            <input
              type={type}
              name={name}
              aria-label={label}
              checked={own}
              onChange={(e) => {
                useOwn(e.target.checked)
                if (e.target.checked && e.nativeEvent instanceof MouseEvent) field.current?.focus()
              }}
            />
          )}
          <textarea
            ref={field}
            rows={1}
            maxLength={4000}
            value={text}
            aria-label={label}
            placeholder={label}
            onPointerDown={() => own || useOwn(true)}
            onChange={(e) => change({ picks: q.many ? picks : [], own: true, text: e.target.value })}
            onKeyDown={(e) => {
              // Enter also ends a word that is put together from several keys.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              send()
            }}
          />
        </div>
      )}
    </fieldset>
  )
}
