import type { AgentTerminal, Result, Results } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { AppWindow, FileCheck } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useNarrow } from '../../lib/useNarrow'
import { useWanted } from '../../lib/wanted'
import { moodOf } from '../terminals/model'
import { firstOf, listeners, website } from './model'
import { ResultList } from './ResultList'
import { SiteView } from './SiteView'
import { useResults } from './useResults'
import { Viewer } from './Viewer'

/** A page that is not wider than this has the list in a popover. The result needs the room. */
const wide = 860

/** A file that the search has found. Most of them are not results, so the list does not have it. */
type Asked = { file: Result; line?: number }

/** What the agent has made: a list, and the chosen result as it is right now. */
export function Preview({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const sessions = listeners(ctx.terminals.list, a.id)
  const { results, problem, refresh } = useResults(
    a.id,
    sessions.some((x) => moodOf(x) === 'working'),
  )
  /** Everything that is newer than the page has come while the user was looking. */
  const [since] = useState(Date.now)
  const [asked, show] = useState<Asked>()
  useWanted('file', ({ project, ...next }) => {
    if (project === a.id) show(next)
  })
  if (!results && !asked)
    return (
      <div className="pvEmpty">
        {problem ? (
          <Notice kind="warn">{translateText(problem, t)}</Notice>
        ) : (
          <p role="status">{t('preview.looking')}</p>
        )}
      </div>
    )
  if (!results?.files.length && !results?.site && !asked)
    return (
      <div className="blank">
        <FileCheck />
        <b>{t('preview.emptyTitle')}</b>
        <p>{t('preview.emptyBody')}</p>
        <span className="flex">
          <button className="btn" onClick={() => ctx.go(a.policy.apps?.length ? 'agentApps' : 'apps')}>
            {t(a.policy.apps?.length ? 'preview.openApps' : 'preview.chooseApp')}
          </button>
          <button className="btn primary" onClick={() => ctx.run(a.id)}>
            {t('terminals.newSession')}
          </button>
        </span>
      </div>
    )
  return <Found {...{ ctx, sessions, results, refresh, since, asked }} leave={() => show(undefined)} />
}

function Found({
  ctx,
  sessions,
  results,
  refresh,
  since,
  asked,
  leave,
}: {
  ctx: Ctx
  sessions: AgentTerminal[]
  /** Until they are there, only the file that was asked for can be seen. */
  results?: Results
  refresh: () => Promise<void>
  since: number
  asked?: Asked
  /** Goes on without the file that was asked for. */
  leave: () => void
}) {
  const { t } = useI18n()
  const { files = [], site, run } = results ?? {}
  const page = useRef<HTMLDivElement>(null),
    narrow = useNarrow(page, wide)
  const [picked, choose] = useState<string>(),
    [hidden, hide] = useState(false)
  const known = picked === website ? !!site : files.some((x) => x.path === picked)
  const chosen = asked?.file.path ?? (known ? picked : results && firstOf(results))
  const file = files.find((x) => x.path === chosen) ?? asked?.file
  const count = files.length + (site ? 1 : 0),
    line = asked?.line
  const list = (done?: () => void) =>
    results ? (
      <ResultList
        results={results}
        chosen={chosen}
        choose={(path) => {
          choose(path)
          leave()
          done?.()
        }}
        since={since}
      />
    ) : (
      <nav className="pvList" aria-label={t('app.page_results')}>
        <p role="status">{t('preview.looking')}</p>
      </nav>
    )
  // Without any result there is only the file that was asked for.
  const others = !results || count > 0,
    beside = others && !narrow && !hidden
  const view = {
    ctx,
    sessions,
    others: !others ? undefined : narrow ? { count, list } : { hidden, flip: () => hide(!hidden) },
  }
  return (
    <div className="pvPage" data-list={beside} ref={page}>
      {beside && list()}
      {file ? (
        // A line can only be shown in the text of a page or a document, not in what it looks like.
        <Viewer
          key={file.path + (line ?? '')}
          {...view}
          x={line ? { ...file, kind: 'code' } : file}
          line={line}
        />
      ) : site ? (
        <SiteView {...view} site={site} run={run} refresh={refresh} />
      ) : (
        <div className="pvEmpty">
          <AppWindow />
        </div>
      )}
    </div>
  )
}
