import { ChevronDown, Palette } from 'lucide-react'
import { useRef, useState } from 'react'
import { AgentSwitcher } from '../../app/AgentSwitcher'
import type { Ctx } from '../../app/context'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { AgentAvatar } from '../agents/AgentAvatars'

/** Change the project for this launch only. Task launches keep their project. */
export function SessionProject({
  ctx,
  choose,
  disabled,
}: {
  ctx: Ctx
  choose?: (id: string) => void
  disabled: boolean
}) {
  const { a, db, editIcon } = ctx
  const { t } = useI18n()
  const [open, show] = useState(false)
  const at = useRef<HTMLButtonElement>(null)
  const label = t('terminals.project')
  const project = (
    <>
      <AgentAvatar id={a.id} />
      <span className="cut">{a.name}</span>
    </>
  )
  return (
    <div className="formPart">
      <span className="formName">{label}</span>
      {choose && db.agents.length > 1 ? (
        <>
          <button
            ref={at}
            type="button"
            className="pick startProject"
            title={a.root}
            aria-label={label + ': ' + a.name}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => show(!open)}
            disabled={disabled}
          >
            {project}
            <ChevronDown />
          </button>
          {open && (
            <Popover at={at} name="switcher" label={label} close={() => show(false)}>
              <AgentSwitcher
                agents={db.agents}
                current={a.id}
                choose={(id) => {
                  show(false)
                  if (id !== a.id) choose(id)
                }}
                editIcon={(id) => {
                  show(false)
                  editIcon(id)
                }}
              />
            </Popover>
          )}
        </>
      ) : (
        <div className="startFixed" title={a.root}>
          {project}
          <button
            type="button"
            className="iconBtn small"
            aria-label={t('agents.editNamed', { name: a.name })}
            aria-haspopup="dialog"
            data-tip={t('agents.editIcon')}
            onClick={() => editIcon(a.id)}
            disabled={disabled}
          >
            <Palette />
          </button>
        </div>
      )}
    </div>
  )
}
