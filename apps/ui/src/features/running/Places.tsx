import type { Live } from '@fledgent/contracts'
import { GitBranch } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import type { Place, Session } from './model'
import type { Open } from './nodes'
import { wholeOf } from './resources'

type Props = {
  agent: string
  root: string
  live: Live
  sessions: Session[]
  places: Place[]
  port: Port
  open: Open
}

/** How far a bar is moved in. Whole steps, so that it rests while nothing really changes. */
const full = (percent: number) => ({
  translate: Math.round(Math.max(2, Math.min(100, percent))) - 100 + '%',
})

/** Where the work happens: the project folder and the worktrees in use. */
export const Places = memo(function Places({ agent, root, live, sessions, places, port, open }: Props) {
  const { t, fmt } = useI18n()
  const name = root.split(/[\\/]/).filter(Boolean).at(-1) ?? root
  const all = wholeOf(live, sessions)
  return (
    <div className="rnPlaces">
      {places.map((p) => {
        const to = [...p.sessions, ...p.lent.map((id) => id + '~')]
        if (!p.tree && live.programs.length) to.push('outside~')
        return p.tree ? (
          <button
            key={p.port}
            className="node rnPlace isTree"
            {...port(p.port, to.join(' '))}
            data-move={p.port}
            onClick={() => open({ pane: 'tree', id: p.tree!.id })}
          >
            <GitBranch />
            <b className="cut">{p.tree.branch ?? p.tree.id}</b>
            <small>{t('running.worktree')}</small>
          </button>
        ) : (
          <button
            key={p.port}
            className="node rnPlace"
            {...port(p.port, to.join(' '))}
            data-move={p.port}
            onClick={() => open({ pane: 'folder' })}
          >
            <AgentAvatar id={agent} />
            <b title={root}>{name}</b>
            {live.branch && <small className="cut">{live.branch}</small>}
            <span className="rnWhole">
              <span>
                <small>{t('running.cpu')}</small>
                <b>{fmt.percent(all.cpu / 100)}</b>
              </span>
              <span className="meter">
                <i style={full(all.cpu)} />
              </span>
              <span>
                <small>{t('running.memory')}</small>
                <b>{fmt.bytes(all.memory).replace(' ', '\u00a0')}</b>
              </span>
              <span className="meter">
                <i style={full((100 * all.memory) / live.room)} />
              </span>
            </span>
            <small>{t('running.processes', { count: all.count })}</small>
          </button>
        )
      })}
    </div>
  )
})
