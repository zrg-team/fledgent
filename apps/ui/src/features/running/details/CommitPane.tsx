import type { LiveCommit, LiveCommitted, LivePlace } from '@fledgent/contracts'
import { toText, translateText, type Text } from '@fledgent/i18n'
import { ArrowLeft, GitCommitHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CopyLine } from '../../../components/CopyLine'
import { useI18n } from '../../../i18n/I18nProvider'
import { running } from '../../../services/api'
import { Ago } from '../Ago'
import { Count } from '../Count'
import type { DetailsProps } from '../Details'
import { linesOf } from '../files'
import { runsAbout } from '../RunDot'
import { BuildLink } from './BuildLink'
import { BuildRows } from './BuildsPane'
import { Part } from './parts'
import { SourceFiles } from './SourceFiles'

export type Committed = { found?: LiveCommitted; problem?: Text }
/** A commit never changes, so it is read once. */
export function useCommit(project: string, tree: string, commit: string): Committed {
  const [state, set] = useState<Committed>({})
  useEffect(() => {
    let left = false
    set({})
    if (commit)
      running.commit(project, tree, commit).then(
        (found) => !left && set({ found }),
        (e) => !left && set({ problem: toText(e) }),
      )
    return () => {
      left = true
    }
  }, [project, tree, commit])
  return state
}

/** One commit: what it says, whether it is on the remote, what CI says about it, and its files. */
export function CommitPane({
  ctx,
  builds,
  place,
  c,
  open,
}: DetailsProps & { place: LivePlace; c: LiveCommit }) {
  const { t } = useI18n()
  const { found, problem } = useCommit(ctx.a.id, place.id, c.id)
  const runs = runsAbout(builds?.runs, c.id)
  const files = found?.files ?? []
  return (
    <>
      <header className="rnHead">
        <button className="rnBack" onClick={() => open({ pane: 'source', tree: place.id })}>
          <ArrowLeft />
          <span className="cut">{place.branch ?? t('source.title')}</span>
        </button>
        <div className="rnHeadTop">
          <span className="tile">
            <GitCommitHorizontal />
          </span>
          <div>
            <h2 title={c.title}>{c.title}</h2>
            <small>
              {c.author} · <Ago at={c.at} />
              {c.sent !== null && ' · ' + t(c.sent ? 'source.isSent' : 'source.isNotSent')}
            </small>
          </div>
        </div>
        {c.sent && place.web && (
          <div className="detailsActs">
            <BuildLink name={c.title} url={place.web.commit + c.id} site={place.web.name} words />
          </div>
        )}
      </header>
      {found?.body && <p className="rnBody">{found.body}</p>}
      {runs.length > 0 && (
        <Part name={t('builds.title')}>
          <BuildRows list={runs} at={builds?.at ?? 0} open={open} />
        </Part>
      )}
      {found ? (
        <Part
          name={t('running.fileCount', { count: files.length + found.left })}
          value={files.length > 0 && <Count {...linesOf(files)} />}
        >
          <ul className="rowList rnFiles">
            <SourceFiles
              files={files}
              left={found.left}
              act={(f) => open({ pane: 'sourceFile', tree: place.id, path: f.path, commit: c.id })}
            />
          </ul>
        </Part>
      ) : (
        <p className="rnNoText">
          {problem
            ? translateText(problem, t)
            : t(found === null ? 'source.goneCommit' : 'common.reading')}
        </p>
      )}
      <CopyLine text={c.id} copy={ctx.copy} />
    </>
  )
}
