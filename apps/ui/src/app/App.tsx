import { Modal } from '../components/Modal'
import { Tips } from '../components/Tips'
import { AddAgent } from '../features/agents/AddAgent'
import { IconDialog } from '../features/agents/IconDialog'
import { LearnResult } from '../features/result/LearnResult'
import { useOwnRuns } from '../features/running/ownRuns'
import { Search } from '../features/search/Search'
import { ChooseAgent } from '../features/terminals/ChooseAgent'
import { StartAgent } from '../features/terminals/StartAgent'
import { useI18n } from '../i18n/I18nProvider'
import { useLive } from '../lib/useLive'
import { AgentView } from './AgentView'
import { isMain } from './context'
import { ErrorNotice } from './ErrorNotice'
import { MainView } from './MainView'
import { AppIcons } from './AppIcons'
import { useController } from './useController'
import { WindowBar } from './WindowBar'

export function App() {
  const { t } = useI18n()
  const app = useController()
  const { ctx, page, editingIcon } = app
  const { a, db, go } = ctx
  const learner = app.outcome && db.agents.find((x) => x.id === app.outcome!.id)
  const error = app.error && <ErrorNotice error={app.error} clear={app.clearError} />
  // An open dialog shows the problem itself.
  const onPage = !app.adding && !app.starting && !editingIcon && error
  const inAgent = !isMain(page) && !!a
  const live = useOwnRuns(useLive(inAgent ? a.id : undefined, page === 'running'))
  return (
    <div className={app.busy ? 'app busy' : 'app'}>
      <AppIcons app={app} live={live.problem ? undefined : live.live}>
        <div className="frame">
          <WindowBar />
          <div className="stage">
            {isMain(page) || !a ? (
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
                mapKey={app.mapKey}
                showMap={app.showMap}
                swapTo={app.swapTo}
                add={app.startAdding}
                error={onPage}
              />
            )}
          </div>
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
        {app.adding && (
          <Modal title={t('app.addAgent')} close={app.stopAdding}>
            {error}
            <AddAgent submit={app.submit} index={db.agents.length} close={app.stopAdding} />
          </Modal>
        )}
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
        {app.busy && <div className="progress" />}
        <Tips />
      </AppIcons>
    </div>
  )
}
