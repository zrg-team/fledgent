import type { Live } from '@fledgent/contracts'
import { GitBranch } from 'lucide-react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import { load, type Place } from './model'
import type { Open } from './nodes'

type Props = {
  agent: string
  root: string
  live: Live
  places: Place[]
  port: Port
  open: Open
}

/** Where the work happens: the project folder and the worktrees in use. */
export function Places({ agent, root, live, places, port, open }: Props) {
  const { t, fmt } = useI18n()
  const name = root.split(/[\\/]/).filter(Boolean).at(-1) ?? root
  const all = load(live)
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
            <span className="meter" title={t('running.cpu')}>
              <i style={{ width: Math.max(2, all.cpu) + '%' }} />
            </span>
            <small>
              {t('running.loadShort', {
                cpu: fmt.percent(all.cpu / 100),
                memory: fmt.bytes(all.memory).replace(' ', '\u00a0'),
              })}
            </small>
          </button>
        )
      })}
    </div>
  )
}
