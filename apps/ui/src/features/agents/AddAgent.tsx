import type { AgentIcon, Client, Request } from '@fledgent/contracts'
import { ArrowRight, FolderOpen, Pencil } from 'lucide-react'
import { useId, useState } from 'react'
import { Bot } from '../../components/Brand'
import { ClientChoice } from '../../components/ClientChoice'
import { useI18n } from '../../i18n/I18nProvider'
import { useMachine } from '../../lib/useMachine'
import { native, demo, folder } from '../../services/api'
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
  async function browse() {
    try {
      const chosen = await folder()
      if (chosen) change(chosen)
    } catch {
      setNoPicker(true)
    }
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
        <label>
          {t('agents.folder')}
          <span className="flex">
            <input
              autoFocus
              required
              value={path}
              onChange={(e) => change(e.target.value)}
              placeholder={t('agents.absolutePath')}
            />
            {native && !demo && (
              <button
                type="button"
                className="iconBtn line"
                aria-label={t('agents.browse')}
                data-tip={t('agents.browse')}
                onClick={browse}
              >
                <FolderOpen />
              </button>
            )}
          </span>
          {noPicker && <small data-tone="ask">{t('agents.enterManually')}</small>}
        </label>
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
