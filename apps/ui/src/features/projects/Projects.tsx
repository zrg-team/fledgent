import { FolderPlus, Plus, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { useI18n } from '../../i18n/I18nProvider'
import { StatusLine } from '../terminals/StatusLine'
import { ProjectCard } from './ProjectCard'
import { RemoveProject } from './RemoveProject'

/** All agents, one for each project folder. The last place in the grid adds another one. */
export function Projects({ ctx, add }: { ctx: Ctx; add: () => void }) {
  const { t } = useI18n()
  const { agents } = ctx.db
  const [removing, setRemoving] = useState<string>()
  const gone = agents.find((a) => a.id === removing)
  return (
    <div className="page">
      <Heading
        title={t('app.page_projects')}
        sub={<StatusLine ctx={ctx} none={t('projects.subtitle')} />}
      >
        <div className="flex">
          <button className="btn" onClick={() => ctx.run()}>
            <SquareTerminal />
            {t('terminals.newSession')}
          </button>
          <button className="btn primary" onClick={add}>
            <Plus />
            {t('app.addAgent')}
          </button>
        </div>
      </Heading>
      <div className="projectGrid">
        {agents.map((a) => (
          <ProjectCard key={a.id} ctx={ctx} a={a} remove={() => setRemoving(a.id)} />
        ))}
        <button className="projectAdd" onClick={add}>
          <i>
            <FolderPlus />
          </i>
          <b>{t('app.addAgent')}</b>
          <small>{t('projects.addHint')}</small>
        </button>
      </div>
      {gone && <RemoveProject ctx={ctx} a={gone} close={() => setRemoving(undefined)} />}
    </div>
  )
}
