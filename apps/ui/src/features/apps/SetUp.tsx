import { programs, type App, type Machine } from '@fledgent/contracts'
import { translateText, type Text } from '@fledgent/i18n'
import { FolderOpen, FolderPlus, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Ctx } from '../../app/context'
import { Choices } from '../../components/Choices'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { lacking, skillTitle, tokensOf } from './model'
import { NewProject } from './NewProject'
import { OldProject } from './OldProject'
import type { Choice } from './useChoice'
import type { Plan } from './useSetUp'
import type { SkillInfo } from './useSkillInfo'

/** Where the app goes: into a new project or into one that is there already. */
export function SetUp({
  ctx,
  app,
  choice,
  info,
  machine,
  problem,
  needsClient,
  start,
  openAgent,
}: {
  ctx: Ctx
  app: App
  choice: Choice
  info: SkillInfo
  machine?: Machine
  needsClient?: ReactNode
  problem: Text
  start: (plan: Plan) => void
  openAgent: (id: string) => void
}) {
  const { t } = useI18n()
  const [place, move] = useState<'new' | 'old'>('new')
  const tokens =
    tokensOf(choice.brief) + choice.skills.reduce((n, s) => n + (info[s.id]?.tokens ?? 0), 0)
  const missing = lacking(app, machine)
  return (
    <div className="setUp">
      <Choices
        name="wide"
        label={t('apps.where')}
        items={[
          { id: 'new', icon: FolderPlus, name: t('apps.panelNew') },
          { id: 'old', icon: FolderOpen, name: t('apps.panelOld') },
        ]}
        chosen={place}
        choose={move}
      />
      {problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {place === 'new' ? (
        <NewProject
          agents={ctx.db.agents}
          install={() => ctx.installClient()}
          {...{ app, machine, start, needsClient }}
        />
      ) : (
        (needsClient ?? (
          <OldProject
            agents={ctx.db.agents}
            app={app}
            choice={choice}
            start={start}
            openAgent={openAgent}
          />
        ))
      )}
      {choice.held.map((id) => (
        <div key={id} className="riskBox">
          <b>
            <TriangleAlert />
            {t('apps.leftOut', { name: skillTitle(id) })}
          </b>
          <label>
            <input type="checkbox" checked={false} onChange={() => choice.flip(id)} />
            {t('apps.risk', { name: skillTitle(id) })}
          </label>
        </div>
      ))}
      {missing.length > 0 && (
        <Notice kind="warn">
          {t('apps.missingMust', { name: missing.map((p) => programs[p.id].title).join(', ') })}
        </Notice>
      )}
      <small>{t('apps.adds', { tokens: t('apps.tokens', { count: tokens }) })}</small>
    </div>
  )
}
