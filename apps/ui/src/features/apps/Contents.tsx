import type { App, Machine, MarketPick } from '@fledgent/contracts'
import { GraduationCap, MonitorCog, RefreshCw, TriangleAlert, Wrench } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Grade } from '../../components/Grade'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { Toggle } from '../../components/Toggle'
import { useI18n } from '../../i18n/I18nProvider'
import { Brief } from './Brief'
import { skillTitle, toolOf } from './model'
import { ProgramRow } from './ProgramRow'
import { SiteLink } from './SiteLink'
import { SkillSheet } from './SkillSheet'
import type { Choice } from './useChoice'
import type { SkillInfo } from './useSkillInfo'

/** Everything the agent gets, to read before it is added. */
export function Contents({
  app,
  choice,
  info,
  machine,
  looking,
  look,
  copy,
}: {
  app: App
  choice: Choice
  info: SkillInfo
  machine?: Machine
  looking: boolean
  look: () => void
  copy: (text: string) => void
}) {
  const { t } = useI18n()
  const [read, open] = useState<MarketPick>()
  return (
    <section>
      <h2>{t('apps.inside')}</h2>
      <p>{t('apps.insideHint')}</p>
      <Brief text={choice.brief} original={app.brief} change={choice.write} />
      {!!app.skills.length && (
        <Part icon={<GraduationCap />} title={t('apps.skills')} about={t('apps.skillsAbout')}>
          {app.skills.map((s) => {
            const found = info[s.id],
              title = found?.name ?? skillTitle(s.id)
            return (
              <li className="appRow" key={s.id} data-off={!choice.isOn(s.id)}>
                {found ? (
                  <Grade grade={found.grade} score={found.score} />
                ) : (
                  <ShelfMark icon={GraduationCap} />
                )}
                <button type="button" onClick={() => open(s)}>
                  <b>{title}</b>
                  <small>
                    {s.registry === 'fledgent' ? t('apps.skillOwn') : (found?.source ?? s.id)}
                    {found === undefined && ' · ' + t('apps.skillChecking')}
                    {found === null && ' · ' + t('apps.skillOffline')}
                  </small>
                  {found?.risky && (
                    <small data-tone="ask">
                      <TriangleAlert />
                      {t('apps.skillRisky')}
                    </small>
                  )}
                </button>
                <Toggle
                  on={choice.isOn(s.id)}
                  flip={() => choice.flip(s.id)}
                  label={t('apps.include', { name: title })}
                />
              </li>
            )
          })}
        </Part>
      )}
      {!!app.tools.length && (
        <Part icon={<Wrench />} title={t('apps.tools')} about={t('apps.toolsAbout')}>
          {app.tools.map((id) => {
            const tool = toolOf(id, t)
            const blocked = tool.runner && machine && !machine.runners.includes(tool.runner)
            return (
              <li className="appRow" key={id} data-off={!choice.isOn(id)}>
                <ShelfMark icon={tool.icon} />
                <span>
                  <b>{tool.title}</b>
                  <small>
                    {tool.by ? t('apps.toolServer', { name: tool.by }) : t('apps.toolOwn')}
                    {' · '}
                    {tool.about}
                  </small>
                  {blocked && (
                    <small data-tone="ask">
                      <TriangleAlert />
                      {t('apps.toolNeeds', { name: tool.runner! })}
                    </small>
                  )}
                </span>
                {tool.site && <SiteLink site={tool.site} />}
                <Toggle
                  on={choice.isOn(id)}
                  flip={() => choice.flip(id)}
                  label={t('apps.include', { name: tool.title })}
                />
              </li>
            )
          })}
        </Part>
      )}
      {!!app.programs.length && (
        <Part
          icon={<MonitorCog />}
          title={t('apps.programs')}
          about={t('apps.programsAbout')}
          action={
            <button type="button" className="btn small" disabled={looking} onClick={look}>
              <RefreshCw className={looking ? 'turning' : ''} />
              {t('apps.checkAgain')}
            </button>
          }
        >
          {app.programs.map((p) => (
            <ProgramRow key={p.id} need={p} machine={machine} looking={looking} copy={copy} />
          ))}
        </Part>
      )}
      {read && <SkillSheet pick={read} found={info[read.id]} close={() => open(undefined)} />}
    </section>
  )
}

function Part({
  icon,
  title,
  about,
  action,
  children,
}: {
  icon: ReactNode
  title: string
  about: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="card appPart">
      <div className="partHead">
        <span className="tile">{icon}</span>
        <span>
          <b>{title}</b>
          <small>{about}</small>
        </span>
        {action}
      </div>
      <ul>{children}</ul>
    </div>
  )
}
