import type { AgentTerminal, Results } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { AppWindow, FileCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { useNarrow } from '../../lib/useNarrow'
import { moodOf } from '../terminals/model'
import { firstOf, listeners, website } from './model'
import { ResultList } from './ResultList'
import { SiteView } from './SiteView'
import { useResults } from './useResults'
import { Viewer } from './Viewer'

/** A page that is not wider than this has the list in a popover. The result needs the room. */
const wide = 860

/** What the agent has made: a list, and the chosen result as it is right now. */
export function Preview({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a } = ctx
  const sessions = listeners(ctx.terminals.list, a.id)
  const { results, old, problem, refresh } = useResults(
    a.id,
    sessions.some((x) => moodOf(x) === 'working'),
  )
  /** Everything that is newer than the page has come while the user was looking. */
  const [since] = useState(Date.now)
  const openedProject = useRef<string>(undefined)
  if (!results)
    return (
      <div className="pvEmpty">
        {problem ? (
          <Notice kind="warn">{translateText(problem, t)}</Notice>
        ) : (
          <p role="status">{t('preview.looking')}</p>
        )}
      </div>
    )
  if (results.files.length || results.site) openedProject.current = a.id
  if (openedProject.current !== a.id)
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
  return <Found key={a.id} {...{ ctx, sessions, results, old, refresh, since }} />
}

function Found({
  ctx,
  sessions,
  results,
  old,
  refresh,
  since,
}: {
  ctx: Ctx
  sessions: AgentTerminal[]
  results: Results
  /** They are those of the last time, and a newer one can come first. */
  old: boolean
  refresh: () => Promise<void>
  since: number
}) {
  const { files, site, run } = results
  const page = useRef<HTMLDivElement>(null),
    narrow = useNarrow(page, wide)
  const first = () =>
    (ctx.tab === website && site) || files.some((x) => x.path === ctx.tab)
      ? ctx.tab
      : (firstOf(results) ?? '')
  const [chosen, choose] = useState(first),
    [hidden, hide] = useState(false),
    /** Somebody has chosen it, so it stays. */
    picked = useRef(false)
  useEffect(() => {
    if (!old && !picked.current) choose(first())
  }, [old])
  const current = files.find((x) => x.path === chosen)
  const retained = useRef(current)
  if (current) retained.current = current
  const file = current ?? (retained.current?.path === chosen ? retained.current : undefined)
  const count = files.length + (site ? 1 : 0)
  const list = (done?: () => void) => (
    <ResultList
      results={results}
      chosen={chosen}
      choose={(path) => {
        picked.current = true
        choose(path)
        done?.()
      }}
      since={since}
    />
  )
  const beside = !narrow && !hidden
  const view = {
    ctx,
    sessions,
    others: narrow ? { count, list } : { hidden, flip: () => hide(!hidden) },
  }
  return (
    <div className="pvPage" data-list={beside} ref={page}>
      {beside && list()}
      {file ? (
        <Viewer watch key={ctx.a.id + '/' + file.path} {...view} x={file} />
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
