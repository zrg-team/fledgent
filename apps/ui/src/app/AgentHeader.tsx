import { ChevronsUpDown, Play } from 'lucide-react'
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

/** Which agent this is, and what can be done with it from every tab. */
export const AgentHeader = memo(function AgentHeader({
  ctx,
  page,
  swapTo,
  add,
}: {
  ctx: Ctx
  page: AgentPage
  /** Shows the same page of another agent. */
  swapTo: (id: string) => void
  add: () => void
}) {
  const { t } = useI18n()
  const { a, db, go } = ctx
  const name = useRef<HTMLButtonElement>(null)
  const [choosing, choose] = useState(false)
  const close = () => choose(false)
  return (
    <header className="agentHead">
      <button className="crumb" onClick={() => go('projects')}>
        {t('app.page_projects')}
      </button>
      <i aria-hidden="true">/</i>
      <button
        ref={name}
        className="agentPick"
        aria-haspopup="dialog"
        aria-expanded={choosing}
        aria-label={a.name + ' · ' + t('app.switchAgent')}
        title={t('app.switchAgent')}
        onClick={() => choose(!choosing)}
      >
        <AgentAvatar id={a.id} />
        <b className="cut">{a.name}</b>
        <ChevronsUpDown />
      </button>
      {choosing && (
        <Popover at={name} close={close} label={t('app.switchAgent')} name="switcher">
          <AgentSwitcher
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
      {/* The end of a path says more than its start. */}
      <span className="agentPath cut" title={a.root}>
        {a.root.length > 52 ? '…' + a.root.slice(-51) : a.root}
      </span>
      {/* From quiet to important: the pages, the option, the main action. */}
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
    </header>
  )
})
