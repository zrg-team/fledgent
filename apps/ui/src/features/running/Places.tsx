import type {
  Client,
  Live,
  LiveBuilds,
  LiveContainers,
  LiveService,
  LiveSource,
  Plan,
} from '@fledgent/contracts'
import {
  AppWindow,
  Bot,
  ChevronDown,
  CodeXml,
  Folder,
  FolderGit2,
  GitBranch,
  Monitor,
  SquareTerminal,
} from 'lucide-react'
import { memo, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Bit } from '../../components/Bit'
import { port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { lastPart } from '../../lib/paths'
import { AgentAvatar } from '../agents/AgentAvatars'
import { AddClient } from '../clients/AddClient'
import { ClientInfo } from '../clients/ClientHealth'
import { useClientWork } from '../clients/useClientWork'
import { useProjectRuns } from '../clients/useProjectRuns'
import { useLimits } from '../costs/useLimits'
import { hasBuilds } from './builds'
import { morePort, type Host, type Place } from './groups'
import type { Session } from './model'
import { buildsPort, containersPort, servicesPort, sourcePort, type Open } from './nodes'
import { wholeOf } from './resources'

type Props = {
  ctx: Ctx
  clients: Client[]
  collapsed: boolean
  toggle: () => void
  live: Live
  sessions: Session[]
  hosts: Host[]
  containers?: LiveContainers
  builds?: LiveBuilds
  services: LiveService[]
  source?: LiveSource
  open: Open
}

const full = (percent: number) => ({
  translate: Math.round(Math.max(0, Math.min(100, percent))) - 100 + '%',
})

/** Project totals include all checkouts, Fledgent runs and independent programs. */
export const Places = memo(function Places({
  ctx,
  clients,
  collapsed,
  toggle,
  live,
  sessions,
  hosts,
  containers,
  builds,
  services,
  source,
  open,
}: Props) {
  const { t, fmt } = useI18n()
  const { id: agent, root } = ctx.a
  const all = wholeOf(live, sessions, containers)
  const known = all.count > 0 || all.memory > 0
  const to = hosts.map((host) => host.id)
  if (!collapsed) to.push(...clients.map(clientPort))
  if (source?.system) to.push(sourcePort + '~')
  if (hasBuilds(builds)) to.push(buildsPort + '~')
  if (containers?.containers.length) to.push(containersPort + '~')
  if (services.length) to.push(servicesPort + '~')
  if (live.programs.length) to.push('outside~')
  return (
    <>
      <div className="rnRoots">
        {!collapsed && !!clients.length && <ClientNodes {...{ ctx, clients, live }} />}
        <div className="rnPlaces">
          <div className="node rnPlace" {...port('folder', to.join(' '))} data-move="folder">
            <button className="rnFolderInfo" onClick={() => open({ pane: 'folder' })}>
              <AgentAvatar id={agent} />
              <span className="rnProject" data-tip={root}>
                <b className="cut">{lastPart(root)}</b>
                {live.branch && <small className="cut">{live.branch}</small>}
              </span>
              <span className="rnWhole">
                <span>
                  <small>{t('running.cpu')}</small>
                  <b>{known ? fmt.percent(all.cpu / 100) : '–'}</b>
                </span>
                <span className="meter">
                  <i style={full(all.cpu)} />
                </span>
                <span>
                  <small>{t('running.memory')}</small>
                  <b>{known ? fmt.bytes(all.memory).replace(' ', '\u00a0') : '–'}</b>
                </span>
                <span className="meter">
                  <i style={full(live.room > 0 ? (100 * all.memory) / live.room : 0)} />
                </span>
              </span>
              <small className="rnProcesses">{t('running.processes', { count: all.count })}</small>
            </button>
            <div className="rnClientTools">
              <button
                aria-expanded={!collapsed && !!clients.length}
                onClick={toggle}
                disabled={!clients.length}
                data-tip={t('overview.clients')}
              >
                <ChevronDown /> <span>{t('map.clientCount', { count: clients.length })}</span>
              </button>
              <AddClient ctx={ctx} />
            </div>
          </div>
        </div>
      </div>
      {!!hosts.length && (
        <div className="rnHosts">
          {hosts.map((host) => (
            <HostNode key={host.id} host={host} />
          ))}
        </div>
      )}
    </>
  )
})

const clientPort = (c: Client) => 'client:' + c

function ClientNodes({ ctx, clients, live }: Pick<Props, 'ctx' | 'clients' | 'live'>) {
  const [plans, setPlans] = useState<Plan[]>()
  const asking = useLimits((data) => setPlans(data.plans), ctx.a)
  const runs = useProjectRuns(ctx, live)
  const { work } = useClientWork(ctx.a.id, runs)
  return (
    <div className="rnClientNodes">
      {clients.map((c) => (
        <div
          className="node rnClient"
          key={c}
          data-client={c}
          data-move={clientPort(c)}
          {...port(clientPort(c))}
        >
          <ClientInfo {...{ ctx, c, work, plans, asking }} />
        </div>
      ))}
    </div>
  )
}

const HostNode = memo(function HostNode({ host }: { host: Host }) {
  const { t } = useI18n()
  const { id, name, sessions, count, working } = host
  const Icon =
    id === 'host:fledgent'
      ? Bit
      : id === 'host:agent'
        ? Bot
        : id === 'host:terminal' || id === 'app:windowsterminal'
          ? SquareTerminal
          : id === 'app:code' || id === 'app:cursor' || id === 'app:code%20-%20insiders'
            ? CodeXml
            : AppWindow
  const label = name + ' · ' + t('running.sessionsHere', { count })
  return (
    <button
      className="node rnHost"
      {...port(id, sessions.join(' '))}
      data-move={id}
      data-pin
      data-working={working}
      aria-pressed={false}
      aria-label={label}
      data-tip={label}
    >
      <Icon />
      <b className="cut">{name}</b>
      <span>{count}</span>
    </button>
  )
})

/** The border belongs to the checkout. Its button traces the sessions inside it. */
export const PlaceHead = memo(function PlaceHead({
  place,
  root,
  branch,
  open,
}: {
  place: Place
  root: string
  branch: string | null
  open: Open
}) {
  const { t } = useI18n()
  const { tree, missing, id, sessions, count } = place
  const own = id === 'runs'
  const Icon = own ? Bot : tree || missing ? FolderGit2 : Folder
  const path = own ? t('running.background') : missing || tree?.path || root
  const name = own || missing ? path : lastPart(path)
  const current = tree ? tree.branch : id === 'project' ? branch : null
  const label = [path, current, t('running.sessionsHere', { count })].filter(Boolean).join(' · ')
  return (
    <header className="rnPlaceHead">
      <button
        className="rnPath"
        {...port(
          id,
          '',
          [...sessions, ...place.linked, ...(place.more ? [morePort(id)] : [])].join('\n'),
        )}
        data-bounds
        data-group
        data-pin={!tree || undefined}
        aria-pressed={tree ? undefined : false}
        onClick={tree ? () => open({ pane: 'tree', id: tree.id }) : undefined}
        aria-label={label}
        data-tip={label}
      >
        <Icon />
        <b className="cut">{name}</b>
        {current && (
          <span className="rnBranchName">
            <GitBranch />
            <span className="cut">{current}</span>
          </span>
        )}
        <span className="rnAmount">{count}</span>
      </button>
      <span className="rnDevice">
        <Monitor />
        {t('running.thisDevice')}
      </span>
    </header>
  )
})
