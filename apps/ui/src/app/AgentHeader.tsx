import { maxSkills021 } from '@fledgent/contracts'
import { Notice } from '../components/Notice'
import { ChevronDown, Play } from 'lucide-react'
import { memo, useRef, useState } from 'react'
import { Popover } from '../components/Popover'
import { AgentAvatar } from '../features/agents/AgentAvatars'
import { VaultButton } from '../features/vault/VaultButton'
import { useI18n } from '../i18n/I18nProvider'
import { needsVault } from '../lib/agent'
import { AgentSwitcher } from './AgentSwitcher'
import { AutoMenu } from './AutoMenu'
import type { AgentPage, Ctx } from './context'
import { agentTools } from './tabs'

/** Live tab counts can change without rendering the switcher or the controls again. */
export const ProjectPicker = memo(function ProjectPicker({
  ctx,
  swapTo,
  add,
}: {
  ctx: Ctx
  /** Shows the same page of another agent. */
  swapTo: (id: string) => void
  add: () => void
}) {
  const { t } = useI18n()
  const { a, db, go } = ctx
  const name = useRef<HTMLButtonElement>(null)
  const [choosing, choose] = useState(false)
  const close = () => choose(false)
  const label = a.name + ' · ' + t('app.switchAgent')
  return (
    <>
      <button
        ref={name}
        className="agentPick"
        aria-haspopup="dialog"
        aria-expanded={choosing}
        aria-label={label}
        data-tip={label}
        onClick={() => choose(!choosing)}
      >
        <AgentAvatar id={a.id} />
        <b className="cut">{a.name}</b>
        <ChevronDown />
      </button>
      {choosing && (
        <Popover at={name} close={close} label={t('app.switchAgent')} name="switcher">
          <AgentSwitcher
            allProjects={() => {
              close()
              go('projects')
            }}
            agents={db.agents}
            current={a.id}
            choose={(id) => {
              close()
              swapTo(id)
            }}
            editIcon={(id) => {
              close()
              ctx.editIcon(id)
            }}
            add={() => {
              close()
              add()
            }}
          />
        </Popover>
      )}
    </>
  )
})

export const AgentActions = memo(function AgentActions({ ctx, page }: { ctx: Ctx; page: AgentPage }) {
  const { t } = useI18n()
  const { a, db, go } = ctx
  return (
    <>
      <div className="agentTools">
        {needsVault(db, a) && page !== 'mcp' && <VaultButton ctx={ctx} compact />}
        {agentTools.map(([id, Icon]) => {
          const label = t(id === 'settings' ? 'app.agentSettings' : `app.page_${id}`)
          return (
            <button
              key={id}
              className="iconBtn"
              data-tip={label}
              aria-label={label}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon />
            </button>
          )
        })}
      </div>
      <AutoMenu key={a.id} ctx={ctx} />
      <button
        className="btn primary runButton"
        aria-label={t('common.runAgent')}
        data-tip={t('common.runAgent')}
        data-when="icon"
        onClick={() => ctx.run(a.id)}
      >
        <Play />
        <span>{t('common.runAgent')}</span>
      </button>
    </>
  )
})

/** Give the user a choice before a manual batch or a background test can break an older window. */
export function SkillWarning({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const { a, send, working } = ctx
  const skills = a.policy.skills ?? []
  if (a.settings.allowMoreSkills || skills.length > maxSkills021) return null
  if (skills.length < maxSkills021 && a.settings.allowMoreSkills !== false) {
    const names = new Set(skills.map((s) => s.name))
    for (const draft of a.documents?.drafts ?? []) names.add(draft.name)
    if (a.trial?.skill) names.add(a.trial.skill.name)
    if (names.size <= maxSkills021) return null
  }
  return (
    <Notice kind="warn skillWarning">
      <div className="between" role="alert">
        <span>{t('errors.skillCompatibility')}</span>
        <button className="btn small" disabled={working} onClick={() => send({ op: 'allowMoreSkills' })}>
          {t('grow.allowMoreSkills')}
        </button>
      </div>
    </Notice>
  )
}
