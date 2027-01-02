import { TaskSettings } from '../tasks/TaskSetup'
import { clients } from '@fledgent/contracts'
import { ChevronRight, RefreshCw } from 'lucide-react'
import type { Ctx } from '../../app/context'
import { Chip } from '../../components/Chip'
import { Logo } from '../../components/Logo'
import { PageBar } from '../../components/PageBar'
import { ToolButton } from '../../components/shelf/ToolRow'
import { Setting } from '../../components/Setting'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { clientsHere } from '../../lib/here'
import { AgentAvatar } from '../agents/AgentAvatars'
import { AutoSettings } from '../grow/AutoSettings'
import { ProjectFiles } from '../projectFiles/ProjectFiles'
import { Reading } from './Reading'
import { RunDefaults } from './RunDefaults'
import { Sources } from './Sources'

/** What one agent learns from and how, and where its profile is. */
export function Settings({ ctx }: { ctx: Ctx }) {
  const { t, fmt } = useI18n()
  const { a, send } = ctx,
    reading = ctx.reading === 'scan'
  return (
    <>
      <PageBar
        facts={!ctx.firstRead && <span>{t('settings.lastRead', { time: fmt.time(a.scan.at) })}</span>}
      >
        <ToolButton
          icon={RefreshCw}
          name={t('common.rescan')}
          busy={reading}
          disabled={ctx.working || reading}
          onClick={() => void send({ op: 'scan', source: a.settings.source })}
        />
      </PageBar>
      <div className="settings">
        <div className="space">
          <RunDefaults key={a.id} ctx={ctx} />
          <TaskSettings key={a.id} id={a.id} />
          <ProjectFiles key={'files-' + a.id} ctx={ctx} />
          <AutoSettings ctx={ctx} />
          <Reading ctx={ctx} />
        </div>
        <div className="space">
          <Sources ctx={ctx} />
          <section className="card pad">
            <h2>{t('settings.profiles')}</h2>
            <p>{t('settings.profilesHint')}</p>
            <div className="rowList">
              {clientsHere(a).map((c) => {
                const { path, state, how } = a.profiles[c]
                return (
                  <button key={c} onClick={() => ctx.run(a.id, c)}>
                    <span className="tile" data-client={c}>
                      <span className="clientLogo">
                        <Logo index={clients.indexOf(c)} />
                      </span>
                    </span>
                    <span>
                      <b>{names[c]}</b>
                      <small>{how === 'app' ? t('projectFiles.profile_app') : path}</small>
                      {how && how !== 'app' && <small>{t(`projectFiles.profile_${how}`)}</small>}
                    </span>
                    <Chip tone={state === 'ready' ? 'good' : state === 'absent' ? undefined : 'warn'}>
                      {t(`common.state_${state}`)}
                    </Chip>
                    <ChevronRight />
                  </button>
                )
              })}
            </div>
          </section>
          <section className="card pad">
            <Setting title={t('agents.icon')} body={t('agents.iconHint')}>
              <button className="btn iconEdit" aria-haspopup="dialog" onClick={() => ctx.editIcon(a.id)}>
                <AgentAvatar id={a.id} />
                {t('agents.editIcon')}
              </button>
            </Setting>
          </section>
        </div>
        <small className="settingsNote">{t('settings.storageNotice')}</small>
      </div>
    </>
  )
}
