import type { LiveBuild, LivePlace, LiveSource } from '@fledgent/contracts'
import { ArrowDown, ArrowUp, Folder, FolderGit2, GitBranch, GitCommitHorizontal } from 'lucide-react'
import { memo } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { lastPart } from '../../lib/paths'
import { Ago } from './Ago'
import { Count } from './Count'
import type { Session } from './model'
import { sourcePort, type Open } from './nodes'
import { RunDot } from './RunDot'
import { conflictsOf, placesToShow, sourceMood } from './source'

const shown = 6

/** What is changed, committed and pushed in the project and in each of its worktrees. */
export const SourceNode = memo(function SourceNode({
  root,
  seen,
  sessions,
  runs,
  port,
  open,
}: {
  root: string
  seen: LiveSource
  sessions: Session[]
  runs?: LiveBuild[]
  port: Port
  open: Open
}) {
  const { t } = useI18n()
  const { front, quiet } = placesToShow(seen, sessions)
  const title = t('source.title')
  const more = front.length - shown
  return (
    <div className="node rnSource" {...port(sourcePort)} data-move={sourcePort}>
      {front.length > 0 && (
        <button
          className="rnOpen"
          aria-label={title}
          onClick={() => open({ pane: 'source', tree: front[0]!.id })}
        />
      )}
      <span className="rnOutsideHead">
        <GitBranch />
        <b>{title}</b>
        {seen.stashed > 0 && <small>{t('source.stashes', { count: seen.stashed })}</small>}
        {seen.fetched !== null && front.some((p) => p.upstream) && (
          <small className="rnFetched">
            {t('source.fetched')} <Ago at={seen.fetched} />
          </small>
        )}
      </span>
      {seen.problem && (
        <small>
          {t(seen.problem === 'other' ? 'source.other' : `source.${seen.problem}`, {
            name: seen.system ?? '',
          })}
        </small>
      )}
      {front.slice(0, shown).map((place) => (
        <Spot key={place.id} {...{ root, place, runs, open }} />
      ))}
      {(more > 0 || quiet > 0) && (
        <small>
          {[
            more > 0 && t('source.moreTrees', { count: more }),
            quiet > 0 && t('source.quietTrees', { count: quiet }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      )}
    </div>
  )
})

/** One folder in one line: its branch, what is not committed, what is not pushed, and the last commit. */
function Spot({
  root,
  place,
  runs,
  open,
}: {
  root: string
  place: LivePlace
  runs?: LiveBuild[]
  open: Open
}) {
  const { t } = useI18n()
  const Icon = place.id ? FolderGit2 : Folder
  const last = place.commits[0]
  const conflicts = conflictsOf(place)
  const name = lastPart(place.id ? place.path : root)
  return (
    <button
      className="rnSpot"
      data-mood={sourceMood(place)}
      data-glide={'source ' + place.id}
      onClick={() => open({ pane: 'source', tree: place.id })}
    >
      <Icon />
      <span className="rnSpotName">
        <b className="cut">{name}</b>
        <small className="cut">{place.branch ?? t('source.detached')}</small>
      </span>
      <span className="rnSpotWork">
        {place.problem ? (
          <em>{t(`source.${place.problem}`)}</em>
        ) : conflicts > 0 ? (
          <em>{t('source.conflicts', { count: conflicts })}</em>
        ) : place.doing ? (
          <em>{t(`source.doing_${place.doing}`)}</em>
        ) : (
          !place.changed && <small>{t('source.clean')}</small>
        )}
        {place.changed > 0 && (
          <>
            <b>{t('source.changes', { count: place.changed })}</b>
            <Count more={place.more} less={place.less} />
          </>
        )}
      </span>
      <span className="rnSpotSync">
        <Sync place={place} />
      </span>
      {last && (
        <span className="rnSpotLast">
          <GitCommitHorizontal />
          <span className="cut">{last.title}</span>
          <RunDot runs={runs} commit={last.id} />
          <Ago at={last.at} />
        </span>
      )}
    </button>
  )
}

/** What is only on this computer, and what is only on the remote. */
export function Sync({ place }: { place: LivePlace }) {
  const { t } = useI18n()
  const { ahead, behind, head, commits } = place
  if (!head || commits[0]?.sent === null) return head ? <small>{t('source.noRemote')}</small> : null
  if (!ahead && !behind) return <small>{t('source.allSent')}</small>
  return (
    <>
      {ahead > 0 && (
        <b>
          <ArrowUp />
          {t('source.toPush', { count: ahead })}
        </b>
      )}
      {behind > 0 && (
        <b>
          <ArrowDown />
          {t('source.toPull', { count: behind })}
        </b>
      )}
    </>
  )
}
