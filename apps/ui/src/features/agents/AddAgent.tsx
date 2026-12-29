import type { AgentIcon, Client, Request } from '@fledgent/contracts'
import { ArrowRight, Pencil } from 'lucide-react'
import { useId, useState } from 'react'
import { Bot } from '../../components/Brand'
import { ClientChoice } from '../../components/ClientChoice'
import { FolderPick } from '../../components/FolderPick'
import { useI18n } from '../../i18n/I18nProvider'
import { useMachine } from '../../lib/useMachine'
import { IconEditor } from './IconEditor'

/** Most folders have a name that also fits an agent. */
const nameOf = (path: string) =>
  (path.split(/[\\/]/).filter(Boolean).at(-1) || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^([^a-z])/, 'repo-$1')
    .slice(0, 48)

export function AddAgent({
  submit,
  index,
  close,
}: {
  submit: (r: Request) => Promise<boolean>
  index: number
  close: () => void
}) {
  const { t } = useI18n()
  const form = useId()
  const [path, dir] = useState(''),
    [name, set] = useState(''),
    [picked, choose] = useState<Client>(),
    [icon, setIcon] = useState<AgentIcon>(),
    [editing, edit] = useState(false),
    [noPicker, setNoPicker] = useState(false)
  const { machine } = useMachine()
  const client = picked ?? machine?.client
  const valid = /^[a-z][a-z0-9-]{0,47}$/.test(name)
  function change(next: string) {
    dir(next)
    set(nameOf(next))
  }
  return (
    <>
      <p>{t('agents.intro')}</p>
      <form
        id={form}
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit({ op: 'create', root: path, name, client, icon })
        }}
      >
        <div className="formPart">
          <span className="formName">{t('agents.folder')}</span>
          <FolderPick
            label={t('agents.folder')}
            path={path}
            choose={change}
            failed={() => setNoPicker(true)}
          />
          {noPicker && <small data-tone="ask">{t('overview.noWindow')}</small>}
        </div>
        <div className="agentName">
          <button
            type="button"
            className="agentFace"
            aria-haspopup="dialog"
            aria-label={t('agents.editIcon')}
            data-tip={t('agents.editIcon')}
            onClick={() => edit(true)}
          >
            <Bot n={index} icon={icon} />
            <Pencil />
          </button>
          <label>
            {t('agents.name')}
            <input
              required
              maxLength={48}
              placeholder="atlas-demo"
              value={name}
              aria-invalid={!!name && !valid}
              aria-describedby={name && !valid ? form + 'name' : undefined}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {name && !valid && (
            <small id={form + 'name'} data-tone="ask">
              {t('agents.nameHint')}
            </small>
          )}
        </div>
        <ClientChoice
          label={t('agents.defaultClient')}
          machine={machine}
          chosen={client}
          choose={choose}
        />
      </form>
      <div className="formEnd">
        <button type="button" className="btn ghost" onClick={close}>
          {t('common.cancel')}
        </button>
        <button className="btn primary" form={form} disabled={!valid || !path.trim() || !client}>
          {t('agents.create')} <ArrowRight />
        </button>
      </div>
      {editing && (
        <IconEditor
          index={index}
          name={name}
          initial={icon}
          close={() => edit(false)}
          save={(value) => {
            setIcon(value ?? undefined)
            return true
          }}
        />
      )}
    </>
  )
}
