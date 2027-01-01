import type { AgentTerminal, Result, ResultSession } from '@fledgent/contracts'
import { translateText } from '@fledgent/i18n'
import { FileCheck, FileDiff, Files, Maximize2, X } from 'lucide-react'
import { type KeyboardEvent, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { mac } from '../../lib/keys'
import { part } from '../../lib/part'
import { listeners, website } from './model'
import { ResultList } from './ResultList'
import { SiteView } from './SiteView'
import { Tool } from './Toolbar'
import type { useResults } from './useResults'
import { Viewer } from './Viewer'

const SessionChanges = part(() => import('./SessionChanges').then((m) => m.SessionChanges))

type Picked = { path?: string; line?: number; file?: Result }

/** What one session has made, in the panel beside it: the list, or the chosen file in its place. */
export function SessionResults({
  ctx,
  terminal,
  session,
  now: { results, problem, refresh },
  picked,
  pick,
  external,
  close,
  embedded,
}: {
  /** Task results already have a title and a close button. */
  embedded?: boolean
  ctx: Ctx
  /** Where the session runs, if that is in the app. It gets the requests. */
  terminal?: AgentTerminal
  /** Its client has given it an ID. Before that nothing can be found. */
  session?: ResultSession
  now: ReturnType<typeof useResults>
  picked?: Picked
  pick: (next?: Picked) => void
  external: (file: Result) => void
  close: () => void
}) {
  const { t } = useI18n()
  const [since] = useState(Date.now)
  const [changes, showChanges] = useState(false)
  // A link can point to a file outside the list of changes.
  const file = results?.files.find((x) => x.path === picked?.path) ?? picked?.file
  const site = picked?.path === website ? results?.site : undefined
  const panel = useRef<HTMLDivElement>(null)
  function back() {
    pick(undefined)
    // What was used goes away with the file. Without this the keys would reach the page around it.
    panel.current?.focus()
  }
  const view = {
    ctx,
    sessions: terminal ? listeners([terminal], ctx.a.id) : [],
    beside: { back, close },
  }
  function key(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    // On the page around it, Escape goes back to the map.
    e.stopPropagation()
    if (file || site) back()
    else close()
  }
  return (
    <div
      ref={panel}
      className="pvBeside"
      role="region"
      aria-label={t('preview.ofSession')}
      tabIndex={-1}
      onKeyDown={key}
    >
      {file ? (
        <Viewer watch key={ctx.a.id + '/' + file.path} {...view} x={file} line={picked?.line} />
      ) : site ? (
        <SiteView {...view} site={site} run={results?.run} refresh={refresh} />
      ) : (
        <>
          {!embedded && (
            <header className="pvTop">
              <span className="tmTitle">
                <b className="cut">{t('app.page_results')}</b>
                <small className="cut">{t('preview.ofSession')}</small>
              </span>
              <span className="tmTools">
                <Tool
                  icon={Maximize2}
                  label={t('preview.ofProject')}
                  act={() => ctx.openResults(ctx.a.id)}
                />
                <Tool icon={X} label={t('preview.close')} act={close} />
              </span>
            </header>
          )}
          <Choices
            name="wide"
            label={t('app.page_results')}
            chosen={changes}
            choose={showChanges}
            items={[
              { id: false, icon: Files, name: t('preview.sessionFiles') },
              { id: true, icon: FileDiff, name: t('preview.sessionChanges'), disabled: !session },
            ]}
          />
          {changes && session ? (
            <SessionChanges key={session.client + ':' + session.key} ctx={ctx} session={session} />
          ) : (
            <>
              {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
              {results && (results.files.length > 0 || results.site) ? (
                <>
                  <ResultList
                    results={results}
                    choose={(path) => pick({ path })}
                    external={external}
                    since={since}
                  />
                  {results.files.some((x) => x.external) && (
                    <small className="pvShortcut">
                      {t('preview.defaultHint', { key: mac ? '⌘' : 'Ctrl' })}
                    </small>
                  )}
                </>
              ) : session && !results ? (
                !problem && (
                  <div className="pvEmpty">
                    <p role="status">{t('preview.looking')}</p>
                  </div>
                )
              ) : (
                <div className="pvEmpty pvFile">
                  <FileCheck />
                  <h2>{t('preview.emptyTitle')}</h2>
                  <p>{t('preview.emptySession')}</p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
