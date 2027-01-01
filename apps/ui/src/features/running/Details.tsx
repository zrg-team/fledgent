import type { Live, LiveBuilds, LiveContainers, LiveService, LiveSource } from '@fledgent/contracts'
import type { Ctx } from '../../app/context'
import { DetailsPanel } from '../../components/details/DetailsPanel'
import { useI18n } from '../../i18n/I18nProvider'
import { hasBuilds } from './builds'
import { BuildPane } from './details/BuildPane'
import { BuildsPane } from './details/BuildsPane'
import { CommitPane } from './details/CommitPane'
import { ContainerPane } from './details/ContainerPane'
import { ContainersPane } from './details/ContainersPane'
import { FilePane } from './details/FilePane'
import { FilesPane } from './details/FilesPane'
import { FolderPane, ProgramsPane } from './details/FolderPane'
import { ServersPane } from './details/ServersPane'
import { ServicesPane } from './details/ServicesPane'
import { SessionPane } from './details/SessionPane'
import { SourceFilePane } from './details/SourceFilePane'
import { SourcePane } from './details/SourcePane'
import { TaskPane } from './details/TaskPane'
import type { Usual } from './effort'
import type { Session } from './model'
import type { MessageMatch, Open, Selection } from './nodes'

export type TalkProps = { talk: boolean; match?: MessageMatch }

export type DetailsProps = {
  ctx: Ctx
  live: Live
  sessions: Session[]
  containers?: LiveContainers
  builds?: LiveBuilds
  services: LiveService[]
  source?: LiveSource
  /** Undefined until it is known. */
  usual?: Usual
  open: Open
  /** Called with the question of a session that was answered here. */
  answered: (ask: string) => void
}

/** Everything about one node, beside the map. */
export function Details({ sel, close, ...props }: DetailsProps & { sel: Selection; close: () => void }) {
  // The two pages of a session are one place, so going from one to the other does not begin anew.
  const { talk, match, ...of } = { talk: false, match: undefined, ...sel }
  const fills = talk || sel.pane === 'file' || sel.pane === 'sourceFile'
  return (
    <DetailsPanel
      of={Object.values(of).join(' ')}
      name={'rnPane' + (fills ? ' rnFills' : '')}
      close={close}
    >
      <Body sel={sel} talk={talk} match={match} {...props} />
    </DetailsPanel>
  )
}

function Body({ sel, talk, match, ...props }: DetailsProps & TalkProps & { sel: Selection }) {
  const { live, sessions, containers, builds, services, source, ctx, open } = props
  if (sel.pane === 'folder') return <FolderPane {...props} />
  if (sel.pane === 'tree') {
    const tree = live.trees.find((x) => x.id === sel.id)
    return tree ? <FolderPane {...props} tree={tree} /> : <Gone />
  }
  if (sel.pane === 'containers')
    return containers?.containers.length ? <ContainersPane seen={containers} open={open} /> : <Gone />
  if (sel.pane === 'container') {
    const c = containers?.containers.find((x) => x.id === sel.id)
    return c ? (
      <ContainerPane key={c.id} {...{ ctx, c, sessions, open }} at={containers!.at} />
    ) : (
      <Gone />
    )
  }
  if (sel.pane === 'builds')
    return builds && hasBuilds(builds) ? <BuildsPane ctx={ctx} seen={builds} open={open} /> : <Gone />
  if (sel.pane === 'build') {
    const b = builds?.runs.find((x) => x.id === sel.id)
    return b ? <BuildPane {...{ ctx, b, open }} at={builds?.at ?? 0} /> : <Gone />
  }
  if (sel.pane === 'services')
    return services.length ? <ServicesPane list={services} {...{ sessions, open }} /> : <Gone />
  if (sel.pane === 'source' || sel.pane === 'commit' || sel.pane === 'sourceFile') {
    const place = source?.places.find((x) => x.id === sel.tree)
    if (!place) return <Gone />
    const key = place.id
    if (sel.pane === 'source') return <SourcePane key={key} {...props} place={place} />
    if (sel.pane === 'sourceFile')
      return <SourceFilePane key={key} {...props} place={place} path={sel.path} commit={sel.commit} />
    const c = [...place.commits, ...place.incoming].find((x) => x.id === sel.id)
    return c ? <CommitPane {...props} place={place} c={c} /> : <Gone />
  }
  if (sel.pane === 'outside') return <ProgramsPane {...props} />
  const s = sessions.find((x) => x.id === (sel.pane === 'session' ? sel.id : sel.session))
  if (!s) return <Gone />
  if (sel.pane === 'session') return <SessionPane {...props} s={s} talk={talk} match={match} />
  if (sel.pane === 'files') return <FilesPane {...props} s={s} />
  if (sel.pane === 'servers') return <ServersPane {...props} s={s} />
  if (sel.pane === 'file') {
    const file = s.files.find((x) => x.path === sel.path)
    return file ? <FilePane {...props} s={s} file={file} /> : <Gone />
  }
  const task = s.tasks.find((x) => x.id === sel.id)
  if (!task) return <Gone />
  return <TaskPane {...props} s={s} task={task} talk={talk} match={match} />
}

function Gone() {
  const { t } = useI18n()
  return (
    <>
      <h2>{t('running.goneTitle')}</h2>
      <p>{t('running.goneBody')}</p>
    </>
  )
}
