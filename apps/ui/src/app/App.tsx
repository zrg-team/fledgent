import { useEffect } from 'react'
import { Soft } from '../components/Soft'
import { Tips } from '../components/Tips'
import { IconDialog } from '../features/agents/IconDialog'
import { LearnResult } from '../features/result/LearnResult'
import { useOwnRuns } from '../features/running/ownRuns'
import { Search } from '../features/search/Search'
import { useSetups } from '../features/setup/store'
import { ChooseAgent } from '../features/terminals/ChooseAgent'
import { part, warm } from '../lib/part'
import { useLive } from '../lib/useLive'
import { AgentView } from './AgentView'
import { isMain } from './context'
import { ErrorNotice } from './ErrorNotice'
import { MainView } from './MainView'
import { AppIcons } from './AppIcons'
import { useController } from './useController'
import { useOpening } from './useOpening'
import { WindowBar } from './WindowBar'

const StartAgent = part(
  () => import('../features/terminals/StartAgent').then((m) => m.StartAgent),
  'startAgent',
)
const Handoffs = part(() => import('../features/tasks/Handoffs').then((m) => m.Handoffs))
/** Its pictures move, and most days nobody adds a project. */
const Setup = part(() => import('../features/setup/Setup').then((m) => m.Setup))
const Tour = part(() => import('../features/setup/Tour').then((m) => m.Tour))

export function App() {
  const app = useController()
  useOpening(app)
  useEffect(() => {
    // Whoever opens it types at once, so its file is read before.
    if (app.ready) warm('startAgent')
  }, [app.ready])
  const { ctx, page, aim, editingIcon } = app
  const { a, db, go } = ctx
  // Until the first answer nothing was asked for by the user, so nothing has to wait for it.
  const busy = app.busy && app.ready
  const learner = app.outcome && db.agents.find((x) => x.id === app.outcome!.id)
  const error = app.error && (
    <ErrorNotice
      error={app.error}
      clear={app.clearError}
      allow={a && (() => void ctx.send({ op: 'allowMoreSkills' }))}
    />
  )
  // An open dialog shows the problem itself.
  const onPage = !app.starting && !editingIcon && error
  const inAgent = !isMain(page) && !!a
  const live = useOwnRuns(useLive(inAgent ? a.id : undefined, page === 'running'))
  const touring = useSetups().touring()
  return (
    <div className={busy ? 'app busy' : 'app'}>
      <AppIcons app={app} live={live.problem ? undefined : live.live}>
        <div className="frame">
          <WindowBar />
          <Soft>
            {app.adding ? (
              <Setup
                ctx={ctx}
                back={app.adding.id}
                returnTo={app.adding.returnTo}
                connected={app.adding.connected}
                clientReady={app.clientReady}
                error={onPage}
                close={app.stopAdding}
              />
            ) : isMain(page) || !a ? (
              <MainView
                ref={app.main}
                ctx={ctx}
                page={isMain(page) ? page : 'projects'}
                ready={app.ready}
                error={onPage}
                open={app.openAgent}
                add={app.startAdding}
              />
            ) : (
              <AgentView
                live={live}
                ref={app.main}
                ctx={ctx}
                page={page}
                aim={isMain(aim.page) ? page : aim.page}
                mapKey={app.mapKey}
                showMap={app.showMap}
                swapTo={app.swapTo}
                add={app.startAdding}
                error={onPage}
              />
            )}
          </Soft>
        </div>
        {app.searching && <Search app={app} close={() => app.setSearching(false)} />}
        {editingIcon && (
          <IconDialog
            name={editingIcon.name}
            index={db.agents.indexOf(editingIcon)}
            initial={editingIcon.icon}
            close={app.closeIcon}
            save={(icon) =>
              app.submit({ op: 'setIcon', id: editingIcon.id, version: editingIcon.version, icon })
            }
          >
            {error}
          </IconDialog>
        )}
        {a && touring === a.id && !app.adding && <Tour ctx={ctx} page={page} />}
        {app.starting && a && (
          <StartAgent
            // On the first page the new session shows in the list there, and nobody is led away.
            ctx={page === 'home' ? { ...ctx, openTerminal: () => void ctx.terminals.refresh() } : ctx}
            from={app.starting}
            submit={app.submit}
            close={app.closeStarting}
          >
            {error}
          </StartAgent>
        )}
        {ctx.outside.choosing && <ChooseAgent ctx={ctx} />}
        {app.outcome && learner && (
          <LearnResult
            a={learner}
            outcome={app.outcome}
            close={app.closeOutcome}
            open={(next) => {
              app.closeOutcome()
              if (learner.id !== a.id) app.openAgent(learner.id)
              go(next)
            }}
          />
        )}
        {busy && <div className="progress" />}
        {a && <Handoffs ctx={ctx} />}
        <Tips />
      </AppIcons>
    </div>
  )
}
