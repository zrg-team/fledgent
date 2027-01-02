import type { LiveTree } from '@fledgent/contracts'
import { MessageCircleQuestion, MessagesSquare, TriangleAlert } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { elapsed } from '../../lib/elapsed'
import { Beat } from './Beat'
import { canClose, useActs } from './acts'
import { canAnswer, lineOf } from './asks/model'
import { effortIn, freshOf, type Usual } from './effort'
import { Elapsed } from './Elapsed'
import { Level } from './Level'
import { titleOf, type Session } from './model'
import type { Open } from './nodes'
import { isOwnRun } from './ownRuns'
import { Orb } from './Orb'
import { loadOf } from './resources'
import { signText } from './signs'
import { NowLine } from './StepLine'
import { StopButton } from './StopButton'
import { Where } from './Where'

/** One session: who it is, what it does this second, what needs a look, and what it takes. */
export const SessionCard = memo(function SessionCard({
  s,
  to,
  host,
  root,
  trees,
  usual,
  port,
  open,
  ask,
}: {
  s: Session
  to: string
  host: string
  root: string
  trees: LiveTree[]
  usual?: Usual
  port: Port
  open: Open
  /** Shows what it asks. */
  ask: (id: string) => void
}) {
  const { t, fmt } = useI18n()
  const state = s.ended ? 'ended' : s.state
  const busy = state === 'working' || state === 'waiting'
  const title = titleOf(s) ?? t('running.untitled')
  const { endSession } = useActs()
  const show = () => open({ pane: 'session', id: s.id })
  const effort = effortIn(s, usual),
    sum = loadOf(s)
  const { work } = s,
    fresh = work ? freshOf(work) : 0
  // A figure that is still counted is no nothing.
  const none = s.reading || (work && !usual) ? '…' : '–'
  // Files that two sessions change are shown where the files are.
  const sign = s.signs.find((x) => x.kind !== 'clash')
  return (
    <div className="node rnCard" data-state={state} {...port(s.id, to)}>
      <button
        className="rnOpen"
        aria-label={[title, names[s.client], host, t(`running.state_${state}`)].join(' · ')}
        onClick={show}
      />
      <span className="rnTop">
        <Orb client={s.client} state={state} session={s} />
        <span className="rnWho">
          <b title={title}>{title}</b>
          <small
            className="cut"
            title={[s.memberName, names[s.client], host].filter(Boolean).join(' · ')}
          >
            {s.memberName && s.memberName + ' · '}
            {names[s.client]}
            <span className="rnVia" data-app={!!s.app && !s.terminal}>
              {' '}
              · {host}
            </span>
            {s.name && s.name !== host && s.name !== title && s.name !== s.memberName && ' · ' + s.name}
          </small>
          <Where s={s} root={root} trees={trees} act={show} />
        </span>
        <span className="rnState">
          <em>{t(`running.state_${state}`)}</em>
          {s.ended ? (
            <time>{elapsed(t, s.ended - s.started)}</time>
          ) : (
            !!(s.since || s.started) && <Elapsed since={s.since || s.started} />
          )}
        </span>
      </span>
      {s.asks && !s.ended && (
        <button className="rnAsked" onClick={() => ask(s.id)}>
          <MessageCircleQuestion />
          <span className="cut">{lineOf(s.asks)}</span>
          <b>{t(canAnswer(s) ? 'running.answer' : 'running.askRead')}</b>
        </button>
      )}
      {busy && (state === 'working' || (s.doing && !s.asks)) && (
        <span className="rnDoing">
          <NowLine doing={s.doing} steps={s.steps} />
          {state === 'working' && <Beat beat={s.beat} live bars={18} />}
        </span>
      )}
      {sign && !s.ended && (
        <span className="rnSign">
          <TriangleAlert />
          {signText(sign, t)}
        </span>
      )}
      <span className="rnTakes">
        <span onClick={show} data-tip={effort && t('running.effortTip', { score: effort.score })}>
          <b>{effort ? <Level level={effort.level} /> : none}</b>
          <small>{t('running.effort')}</small>
        </span>
        <span
          onClick={show}
          data-tip={
            work
              ? t('running.tokensTip', {
                  all: fmt.compact(fresh + work.read),
                  read: fmt.compact(work.read),
                })
              : undefined
          }
        >
          <b>{work ? fmt.compact(fresh) : s.reading ? '…' : '–'}</b>
          <small>{t('running.tokens')}</small>
        </span>
        <span>
          <b>{s.ended || !sum.count ? '–' : fmt.percent(sum.cpu / 100)}</b>
          <small>{t('running.cpu')}</small>
        </span>
        <span
          onClick={show}
          data-tip={sum.count ? t('running.processes', { count: sum.count }) : undefined}
        >
          <b>{s.ended || !sum.count ? '–' : fmt.bytes(sum.memory)}</b>
          <small>{t('running.memory')}</small>
        </span>
        {!s.ended && (
          <span className="rnActs">
            {(s.key || s.terminal) && (
              <button
                className="iconBtn small"
                data-tip={t('running.hit_session')}
                aria-label={t('running.hit_session') + ': ' + title}
                onClick={() => open({ pane: 'session', id: s.id, talk: true })}
              >
                <MessagesSquare />
              </button>
            )}
            {canClose(s) && (
              <StopButton
                end={() => endSession(s)}
                name={title}
                sum={sum}
                stays={t(isOwnRun(s) ? 'running.stopRun' : 'running.stopSession')}
              />
            )}
          </span>
        )}
      </span>
    </div>
  )
})
