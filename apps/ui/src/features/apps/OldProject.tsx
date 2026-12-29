import { maxApps, type App, type View } from '@fledgent/contracts'
import { Check, Plus, Search, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'
import { already, skillTitle, toolOf } from './model'
import type { Choice } from './useChoice'
import type { Plan } from './useSetUp'

const manyProjects = 6

/** One of the projects that are there, and what the app changes in it. */
export function OldProject({
  agents,
  app,
  choice,
  start,
  openAgent,
}: {
  agents: View[]
  app: App
  choice: Choice
  start: (plan: Plan) => void
  openAgent: (id: string) => void
}) {
  const { t } = useI18n()
  const uses = (a: View) => !!a.policy.apps?.some((u) => u.id === app.id)
  const isFull = (a: View) => !uses(a) && (a.policy.apps?.length ?? 0) >= maxApps
  const [id, pick] = useState(() => agents.find((a) => !uses(a) && !isFull(a))?.id),
    [query, search] = useState('')
  if (!agents.length) return <p>{t('apps.noProjects')}</p>
  const words = query.trim().toLowerCase()
  const shown = agents.filter((a) => (a.name + ' ' + a.root).toLowerCase().includes(words))
  const a = agents.find((x) => x.id === id)
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (a && uses(a)) openAgent(a.id)
        else if (a) start({ agent: a, client: a.client })
      }}
    >
      <div className="formPart">
        {agents.length > manyProjects && (
          <span className="field">
            <Search />
            <input
              type="search"
              aria-label={t('apps.findProject')}
              placeholder={t('apps.findProject')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </span>
        )}
        <div className="rowList projectPicks" role="radiogroup" aria-label={t('apps.panelOld')}>
          {shown.map((x) => (
            <label key={x.id} className="row" data-on={id === x.id} data-off={isFull(x)}>
              <input
                type="radio"
                name="project"
                checked={id === x.id}
                disabled={isFull(x)}
                onChange={() => pick(x.id)}
              />
              <AgentAvatar id={x.id} />
              <span>
                <b className="cut">{x.name}</b>
                <small className="cut" title={x.root}>
                  {isFull(x) ? t('apps.full', { count: maxApps }) : uses(x) ? t('apps.hasIt') : x.root}
                </small>
              </span>
              {uses(x) && <Check />}
            </label>
          ))}
        </div>
      </div>
      {a && !uses(a) && <Changes a={a} app={app} choice={choice} />}
      <button className="btn primary big" disabled={!a}>
        {a && uses(a) ? t('apps.open', { name: a.name }) : t('apps.setUpIn', { name: a?.name ?? '…' })}
      </button>
    </form>
  )
}

/** What the setup adds to a project, and what is there already. */
function Changes({ a, app, choice }: { a: View; app: App; choice: Choice }) {
  const { t } = useI18n()
  const have = already(a, app)
  const skills = choice.skills.filter((s) => !have.skills.includes(s.id)).length,
    tools = choice.tools.filter((id) => !have.tools.includes(id)).length
  const there = [
    ...choice.skills.filter((s) => have.skills.includes(s.id)).map((s) => skillTitle(s.id)),
    ...choice.tools.filter((id) => have.tools.includes(id)).map((id) => toolOf(id, t).title),
  ]
  return (
    <div className="changeList">
      <h3>{t('apps.changes', { name: a.name })}</h3>
      <ul className="checkList">
        <li>
          <Undo2 />
          {t('apps.changeBrief')}
        </li>
        {skills > 0 && (
          <li>
            <Plus />
            {t('apps.changeSkills', { count: skills })}
          </li>
        )}
        {tools > 0 && (
          <li>
            <Plus />
            {t('apps.changeTools', { count: tools })}
          </li>
        )}
        {there.length > 0 && (
          <li>
            <Check />
            {t('apps.changeThere', { names: there.join(', ') })}
          </li>
        )}
        <li>
          <Check />
          {t('apps.changeNothing')}
        </li>
      </ul>
    </div>
  )
}
