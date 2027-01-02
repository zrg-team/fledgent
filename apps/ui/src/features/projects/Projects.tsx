import { projectHost } from '../../services/host'
import { translateText } from '@fledgent/i18n'
import { FolderPlus, Plus, SquareTerminal, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { Ctx } from '../../app/context'
import { Heading } from '../../components/Heading'
import { useI18n } from '../../i18n/I18nProvider'
import { StatusLine } from '../terminals/StatusLine'
import { cardOf, lastCards } from './card'
import { ProjectCard } from './ProjectCard'
import { RemoveProject } from './RemoveProject'

/** All agents, one for each project folder. The last place in the grid adds another one. */
export function Projects({
  ctx,
  ready,
  add,
}: {
  ctx: Ctx
  /** The first answer has arrived. */
  ready: boolean
  add: () => void
}) {
  const { t } = useI18n()
  const { agents, unreadable } = ctx.db
  const [removing, setRemoving] = useState<string>()
  const gone = agents.find((a) => a.id === removing)
  return (
    <div className="page">
      <Heading
        title={t('app.page_projects')}
        sub={<StatusLine ctx={ctx} none={t('projects.subtitle')} />}
      >
        <div className="flex">
          <button disabled={!!projectHost?.runUnavailable} className="btn" onClick={() => ctx.run()}>
            <SquareTerminal />
            {t('terminals.newSession')}
          </button>
          <button className="btn primary" onClick={add}>
            <Plus />
            {t(projectHost ? 'projects.importCopy' : 'app.addAgent')}
          </button>
        </div>
      </Heading>
      {projectHost && <projectHost.Status />}
      <div className="projectGrid">
        {ready
          ? agents.map((a) => (
              <ProjectCard key={a.id} ctx={ctx} a={cardOf(a, t)} remove={() => setRemoving(a.id)} />
            ))
          : lastCards.map((a) => <ProjectCard key={a.id} ctx={ctx} a={a} />)}
        {!ready && !lastCards.length && [0, 1, 2].map((i) => <NoCard key={i} />)}
        {unreadable?.map(({ name, root, problem }) => (
          <article className="card projectUnreadable" key={root}>
            <strong>
              <TriangleAlert size={18} />
              {t('projects.unreadable')}
            </strong>
            <b>{name}</b>
            <small>{root}</small>
            <span>{translateText(problem, t)}</span>
          </article>
        ))}
        <button className="projectAdd" onClick={add}>
          <i>
            <FolderPlus />
          </i>
          <b>{t(projectHost ? 'projects.importCopy' : 'app.addAgent')}</b>
          <small>{t('projects.addHint')}</small>
        </button>
      </div>
      {gone && <RemoveProject ctx={ctx} a={gone} close={() => setRemoving(undefined)} />}
    </div>
  )
}

/** Something comes here, and nobody knows yet what. It has the measures of a card. */
function NoCard() {
  return (
    <article className="card project noCard" aria-busy="true">
      <div className="projectHead">
        <i className="bone projectPlate" />
        <span>
          <i className="bone" />
          <i className="bone" />
        </span>
      </div>
      <p className="projectNow" />
      <dl>
        {[0, 1, 2].map((i) => (
          <i className="bone" key={i} />
        ))}
      </dl>
      <footer>
        <i className="bone" />
      </footer>
    </article>
  )
}
