import { clients, type LiveBuild, type LiveCommit, type LivePlace } from '@fledgent/contracts'
import { ArrowUpRight, ChevronRight, CircleDashed, FolderGit2, GitBranch } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { CopyLine } from '../../../components/CopyLine'
import { Facts } from '../../../components/details/Facts'
import { Logo } from '../../../components/Logo'
import { useI18n } from '../../../i18n/I18nProvider'
import { names } from '../../../lib/clients'
import { lastPart } from '../../../lib/paths'
import { Ago } from '../Ago'
import { Count } from '../Count'
import type { DetailsProps } from '../Details'
import { linesOf } from '../files'
import { titleOf } from '../model'
import type { Open } from '../nodes'
import { RunDot } from '../RunDot'
import { byWhom, conflictsOf, splitCommits } from '../source'
import { Sync } from '../SourceNode'
import { LeadRow, Part } from './parts'
import { SourceFiles } from './SourceFiles'

/** So many changes are all open at once. */
const few = 12

/** One folder: what is not committed and who wrote it, what is not pushed, and the last commits. */
export function SourcePane({
  ctx,
  sessions,
  source,
  builds,
  place,
  open,
}: DetailsProps & { place: LivePlace }) {
  const { t } = useI18n()
  const tree = place.id
  const others = source!.places.filter((p) => p !== place)
  const conflicts = conflictsOf(place)
  const { unsent, others: older } = splitCommits(place)
  const rows = (list: LiveCommit[]) => (
    <Commits list={list} tree={tree} runs={builds?.runs} open={open} />
  )
  return (
    <>
      <header className="rnHead">
        <div className="rnHeadTop">
          <span className="tile">
            <GitBranch />
          </span>
          <div>
            <h2>{place.branch ?? t('source.detached')}</h2>
            <small className="cut">
              {lastPart(tree ? place.path : ctx.a.root)}
              {place.upstream && ' · ' + place.upstream}
            </small>
          </div>
        </div>
        <span className="rnSpotSync">
          <Sync place={place} />
        </span>
      </header>
      {place.problem && <p className="rnSign">{t(`source.${place.problem}`)}</p>}
      {place.doing && (
        <p className="rnSign">
          {t(`source.doing_${place.doing}`)}
          {conflicts > 0 && ' · ' + t('source.conflicts', { count: conflicts })}
        </p>
      )}
      {!place.problem && <Changes place={place} sessions={sessions} open={open} />}
      {unsent.length > 0 && (
        <Part name={t('source.notPushed')} value={place.ahead}>
          {rows(unsent)}
        </Part>
      )}
      {place.incoming.length > 0 && (
        <Part name={t('source.notHere')} value={place.behind}>
          {rows(place.incoming)}
        </Part>
      )}
      {older.length > 0 && <Part name={t('source.latest')}>{rows(older)}</Part>}
      {others.length > 0 && (
        <Part name={t('source.otherFolders')}>
          <ul className="rowList">
            {others.map((p) => (
              <LeadRow
                key={p.id}
                icon={p.id ? FolderGit2 : GitBranch}
                name={lastPart(p.id ? p.path : ctx.a.root)}
                about={
                  p.changed
                    ? t('source.changes', { count: p.changed })
                    : p.ahead
                      ? t('source.toPush', { count: p.ahead })
                      : t('source.clean')
                }
                act={() => open({ pane: 'source', tree: p.id })}
              />
            ))}
          </ul>
        </Part>
      )}
      <Facts
        rows={[
          [t('source.follows'), place.upstream],
          [t('source.fetched'), source!.fetched !== null && <Ago at={source!.fetched} />],
          [t('source.stashed'), source!.stashed],
        ]}
      />
      <CopyLine text={tree ? place.path : ctx.a.root} copy={ctx.copy} />
    </>
  )
}

/** What is not committed, by the session that wrote it last. */
function Changes({
  place,
  sessions,
  open,
}: { place: LivePlace } & Pick<DetailsProps, 'sessions' | 'open'>) {
  const { t } = useI18n()
  const { groups, rest } = useMemo(() => byWhom(place, sessions), [place, sessions])
  const act = (f: { path: string }) => open({ pane: 'sourceFile', tree: place.id, path: f.path })
  const whole = place.files.length <= few
  const left = place.changed - place.files.length
  const title = place.changed ? t('source.changes', { count: place.changed }) : t('source.local')
  return (
    <Part name={title} value={place.changed > 0 && <Count more={place.more} less={place.less} />}>
      {!place.changed && <p className="rnNoText">{t('source.cleanBody')}</p>}
      {place.changed > 0 && (
        <ul className="rowList rnFiles">
          {groups.map(({ s, files }) => (
            <Fold
              key={s.id}
              icon={<Logo index={clients.indexOf(s.client)} />}
              name={titleOf(s) ?? names[s.client]}
              files={files}
              first={whole}
              go={{ name: t('source.openSession'), act: () => open({ pane: 'session', id: s.id }) }}
            >
              <SourceFiles files={files} act={act} />
            </Fold>
          ))}
          {rest.length > 0 &&
            (groups.length ? (
              <Fold
                key="rest"
                icon={<CircleDashed />}
                name={t('source.byNobody')}
                files={rest}
                first={whole}
              >
                <SourceFiles files={rest} left={left} act={act} />
              </Fold>
            ) : (
              <SourceFiles files={rest} left={left} act={act} />
            ))}
        </ul>
      )}
    </Part>
  )
}
function Fold({
  icon,
  name,
  files,
  first,
  go,
  children,
}: {
  icon: ReactNode
  name: string
  files: { more: number | null; less: number | null }[]
  first: boolean
  go?: { name: string; act: () => void }
  children: ReactNode
}) {
  const { t } = useI18n()
  const [shown, show] = useState(first)
  return (
    <>
      <li className="rnFold">
        <button aria-expanded={shown} className="rnFolder" onClick={() => show(!shown)}>
          <ChevronRight />
          {icon}
          <span className="cut" title={name}>
            {name}
          </span>
          <small>{t('running.fileCount', { count: files.length })}</small>
          <Count {...linesOf(files)} />
        </button>
        {go && (
          <button className="iconBtn small" data-tip={go.name} aria-label={go.name} onClick={go.act}>
            <ArrowUpRight />
          </button>
        )}
      </li>
      {shown && children}
    </>
  )
}

function Commits({
  list,
  tree,
  runs,
  open,
}: {
  list: LiveCommit[]
  tree: string
  runs?: LiveBuild[]
  open: Open
}) {
  return (
    <ul className="rowList rnCommits">
      {list.map((c) => (
        <li key={c.id}>
          <button onClick={() => open({ pane: 'commit', tree, id: c.id })}>
            <span>
              <b className="cut" title={c.title}>
                {c.title}
              </b>
              <small>
                <code>{c.id.slice(0, 7)}</code> · {c.author} · <Ago at={c.at} />
              </small>
            </span>
            <RunDot runs={runs} commit={c.id} />
            <ChevronRight />
          </button>
        </li>
      ))}
    </ul>
  )
}
