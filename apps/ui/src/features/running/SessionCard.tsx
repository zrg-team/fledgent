import { Cable, GitBranch } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { elapsed } from '../../lib/elapsed'
import { Beat } from './Beat'
import { Elapsed } from './Elapsed'
import { branches, servers, titleOf, type Session } from './model'
import { taskPort, type Open } from './nodes'
import { Orb } from './Orb'
import { NowLine } from './StepLine'

/** One session: who it is, what it does this second, and how busy it was. */
export function SessionCard({ s, port, open }: { s: Session; port: Port; open: Open }) {
  const { t, fmt } = useI18n()
  const state = s.ended ? 'ended' : s.state
  const busy = state === 'working' || state === 'waiting'
  const mcp = servers(s)
  const own = branches(s)
  const to = own.length
    ? own.map(({ task }) => taskPort(s.id, task.id) + (task.ended ? '~' : '')).join(' ')
    : taskPort(s.id, 'trail') + '~'
  const title = titleOf(s) ?? t('running.untitled')
  return (
    <button
      className="node rnCard"
      data-state={state}
      {...port(s.id, to)}
      onClick={() => open({ pane: 'session', id: s.id })}
    >
      <span className="rnTop">
        <Orb client={s.client} state={state} />
        <span className="rnWho">
          <b title={title}>{title}</b>
          <small className="cut">
            {names[s.client]}
            {s.name && s.name !== title && ' · ' + s.name}
            {s.folder && ' · ' + s.folder}
          </small>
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
        <>
          <NowLine doing={s.doing} steps={s.steps} />
          <span className="rnFoot">
            <Beat beat={s.beat} live={state === 'working'} />
            {s.context > 0 && (
              <small title={t('running.context')}>
                {t('running.contextShort', { tokens: fmt.compact(s.context) })}
              </small>
            )}
            {s.branch && s.tree && (
              <small className="isLabel">
                <GitBranch />
                <span className="cut">{s.branch}</span>
              </small>
            )}
            {mcp.length > 0 && (
              <small className="isLabel" title={mcp.map((x) => x.title).join(', ')}>
                <Cable />
                <span className="cut">
                  {mcp.length === 1 ? mcp[0].title : t('running.kind_server', { count: mcp.length })}
                </span>
              </small>
            )}
          </span>
        </>
      )}
    </button>
  )
}
