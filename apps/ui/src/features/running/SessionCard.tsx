import type { LiveTree } from '@fledgent/contracts'
import { MessagesSquare, TriangleAlert } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { elapsed } from '../../lib/elapsed'
import { Beat } from './Beat'
import { canClose, useActs } from './acts'
import { effortIn, freshOf, type Usual } from './effort'
import { Elapsed } from './Elapsed'
import { Level } from './Level'
import { branches, servers, titleOf, type Session } from './model'
import { filesPort, serversPort, taskPort, type Open } from './nodes'
import { Orb } from './Orb'
import { sumOf } from './resources'
import { signText } from './signs'
import { NowLine } from './StepLine'
import { StopButton } from './StopButton'
import { Where } from './Where'

/** One session: who it is, what it does this second, what needs a look, and what it takes. */
export const SessionCard = memo(function SessionCard({
  s,
  root,
  trees,
  usual,
  port,
  open,
}: {
  s: Session
  root: string
  trees: LiveTree[]
  usual?: Usual
  port: Port
  open: Open
}) {
  const { t, fmt } = useI18n()
  const state = s.ended ? 'ended' : s.state
  const busy = state === 'working' || state === 'waiting'
  const to = [
    ...branches(s).map(({ task }) => taskPort(s.id, task.id) + (task.ended ? '~' : '')),
    ...(s.files.length ? [filesPort(s.id) + '~'] : []),
    ...(servers(s).length ? [serversPort(s.id) + '~'] : []),
  ].join(' ')
  const title = titleOf(s) ?? t('running.untitled')
  const { endSession } = useActs()
  const show = () => open({ pane: 'session', id: s.id })
  const effort = effortIn(s, usual),
    sum = sumOf(s.processes)
  const { work } = s,
    fresh = work ? freshOf(work) : 0
  // A figure that is still counted is no nothing.
  const none = s.reading || (work && !usual) ? '…' : '–'
  // Files that two sessions change are shown where the files are.
  const sign = s.signs.find((x) => x.kind !== 'clash')
  return (
    <div className="node rnCard" data-state={state} {...port(s.id, to)}>
      <button className="rnOpen" aria-label={title} onClick={show} />
      <span className="rnTop">
        <Orb client={s.client} state={state} />
        <span className="rnWho">
          <b title={title}>{title}</b>
          <small className="cut">
            {names[s.client]}
            {s.name && s.name !== title && ' · ' + s.name}
          </small>
          <Where s={s} root={root} trees={trees} act={show} />
        </span>
        <span className="rnState">
          <em>{t(`running.state_${state}`)}</em>
          {s.ended ? (
            <time>{elapsed(t, s.ended - s.started)}</time>
          ) : (
            <Elapsed since={busy ? s.since : s.since || s.started} />
          )}
        </span>
      </span>
      {busy && (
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
        <span data-tip={effort && t('running.effortTip', { score: effort.score })}>
          <b>
            {effort ? (
              <>
                <Level level={effort.level} />
                {t(`running.level_${effort.level}`)}
              </>
            ) : (
              none
            )}
          </b>
          <small>{t('running.effort')}</small>
        </span>
        <span
          data-tip={
            work && fresh
              ? t('running.tokensTip', {
                  all: fmt.compact(fresh + work.read),
                  read: fmt.compact(work.read),
                })
              : undefined
          }
        >
          <b>{fresh ? fmt.compact(fresh) : s.reading ? '…' : '–'}</b>
          <small>{t('running.tokens')}</small>
        </span>
        <span>
          <b>{s.ended ? '–' : fmt.percent(sum.cpu / 100)}</b>
          <small>{t('running.cpu')}</small>
        </span>
        <span data-tip={t('running.processes', { count: sum.count })}>
          <b>{s.ended ? '–' : fmt.bytes(sum.memory)}</b>
          <small>{t('running.memory')}</small>
        </span>
        {!s.ended && (
          <span className="rnActs">
            {(s.key || s.terminal) && (
              <button
                className="iconBtn small"
                data-tip={t('running.talk')}
                aria-label={t('running.talk') + ': ' + title}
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
                stays={t('running.stopSession')}
              />
            )}
          </span>
        )}
      </span>
    </div>
  )
})
