import type { AgentTerminal, LiveQuestion, LiveRun } from '@fledgent/contracts'
import { Check, FolderOpen, Maximize2, Square, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { elapsed } from '../../lib/elapsed'
import { terminal } from '../../services/api'
import { Elapsed } from '../running/Elapsed'
import { kinds } from '../running/icons'
import { Conversation } from './Conversation'
import { Doing } from './Doing'
import { useFind } from './find'
import { FindButton } from './FindButton'
import { Mark } from './Mark'
import { moodOf, nameOf } from './model'
import { PaneTitle } from './Picker'
import { useAct } from './useAct'

/** The question on the page: the chosen one, or else the newest that goes on, or the last one. */
const questionIn = ({ asked }: LiveRun, id?: string) =>
  asked.find((q) => q.id === id) ?? asked.findLast((q) => !q.ended) ?? asked.at(-1)
/** The part of a run that the page shows, for its text and for a search in it. */
export function sourceOfRun(run: LiveRun, id?: string) {
  const q = questionIn(run, id)
  return q && { client: run.client, key: run.id, task: q.id }
}

const ends = {
  done: 'terminals.runDone',
  failed: 'terminals.runFailed',
  stopped: 'terminals.runStopped',
  lost: 'terminals.runLost',
} as const

/**
 * Work that Fledgent gives to a client itself: its questions, and beside them what was asked and
 * answered. There is no terminal behind it, so nobody can write to it.
 */
export function OwnRunPane({
  ctx,
  x,
  run,
  at,
  active,
  agent,
  enlarge,
}: {
  ctx: Ctx
  x: AgentTerminal
  run: LiveRun
  /** The question that the user has chosen. Without one the page follows the run. */
  at?: string
  active: boolean
  /** On the page of this project. */
  agent?: string
  /** Shows only this run. It is one of several now, and there is no room for all its questions. */
  enlarge?: () => void
}) {
  const { t } = useI18n()
  const { terminals } = ctx,
    { busy, act } = useAct(ctx)
  const { asked, ended } = run,
    q = questionIn(run, at),
    open = !!q && !q.ended && !ended
  const from = sourceOfRun(run, at),
    find = useFind(from)
  const mood = moodOf(x),
    title = nameOf(x),
    client = names[x.client],
    project = ctx.db.agents.find((a) => a.id === x.agent)?.name
  const stop = () => void act(() => terminal.stop(x.id))
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [q?.id])
  return (
    <section
      className="tmPane ownRun"
      data-active={active}
      data-mood={mood}
      aria-label={title}
      onFocusCapture={() => !active && terminals.choose(x.id)}
    >
      <header>
        <PaneTitle
          mark={<Mark x={x} mood={mood} />}
          title={title}
          about={[
            !agent && (project ?? t(x.agent ? 'terminals.otherProject' : 'notices.computer')),
            client,
            t('terminals.byFledgent'),
            run.auto && t('notices.background'),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Doing x={x} mood={mood} />
        <span className="tmTools">
          <FindButton find={find} before={enlarge} />
          {project && !agent && (
            <button
              className="iconBtn"
              data-tip={t('terminals.openProject')}
              aria-label={t('terminals.openProject')}
              onClick={() => ctx.openProject(x.agent)}
            >
              <FolderOpen />
            </button>
          )}
          {enlarge && (
            <>
              <button
                className="iconBtn"
                data-main
                data-tip={t('terminals.enlarge')}
                aria-label={t('terminals.enlarge')}
                onClick={enlarge}
              >
                <Maximize2 />
              </button>
              <button
                className="iconBtn"
                data-tip={t('tidy.stop')}
                aria-label={t('tidy.stop')}
                disabled={busy}
                onClick={stop}
              >
                <Square />
              </button>
            </>
          )}
        </span>
      </header>
      <div className="ownBoth">
        {!enlarge && Math.max(run.of, asked.length) > 1 && (
          <div className="ownAsked" ref={list} role="group" aria-label={t('terminals.questions')}>
            {asked.map((one) => (
              <Asked
                key={one.id}
                q={one}
                over={!!ended}
                current={one === q}
                choose={() => terminals.look({ kind: 'task', terminal: x.id, id: one.id })}
              />
            ))}
          </div>
        )}
        {q && from ? (
          <Conversation
            key={q.id}
            from={from}
            ended={!open}
            works={open ? q.since : undefined}
            find={find}
            bare
          />
        ) : (
          <div className="tmFacts">
            <p className="tmQuiet">{t(ended ? 'terminals.noQuestion' : 'tidy.preparing')}</p>
          </div>
        )}
      </div>
      {q?.failed && <Notice kind="warn">{t('terminals.gaveNone', { client })}</Notice>}
      {!enlarge && (
        <footer>
          <p>{ended ? t(ends[ended.how]) : t('terminals.runAbout', { client })}</p>
          {ended ? (
            <button className="btn" disabled={busy} onClick={() => void act(() => terminal.close(x.id))}>
              {t('terminals.remove')}
            </button>
          ) : (
            <button className="btn" disabled={busy} onClick={stop}>
              <Square />
              {t(busy ? 'tidy.stopping' : 'tidy.stop')}
            </button>
          )}
        </footer>
      )}
    </section>
  )
}

/** One question: what it is about, and how long the answer took. */
function Asked({
  q,
  over,
  current,
  choose,
}: {
  q: LiveQuestion
  /** The run has ended, so no answer comes any more. */
  over: boolean
  current: boolean
  choose: () => void
}) {
  const { t } = useI18n()
  const { about, since, ended, failed } = q,
    open = !ended && !over
  // It can take minutes, so nothing turns meanwhile. The clock beside it goes on.
  const Icon = open ? kinds.question : failed ? X : ended ? Check : Square
  const note = [about, failed && t('terminals.noAnswer'), !ended && over && t('terminals.mood_stopped')]
  const says = note.filter(Boolean).join(' · ')
  return (
    <button
      className="tmWork"
      data-ended={!open}
      data-failed={failed}
      aria-current={current || undefined}
      onClick={choose}
    >
      <Icon />
      <span>
        <b className="cut">{t('running.question', { n: q.id })}</b>
        {says && (
          <small className="cut" title={says}>
            {says}
          </small>
        )}
      </span>
      {ended ? <time>{elapsed(t, ended - since)}</time> : open && <Elapsed since={since} />}
    </button>
  )
}
