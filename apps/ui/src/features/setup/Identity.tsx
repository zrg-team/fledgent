import { slug, type Client, type Machine } from '@fledgent/contracts'
import { Pencil } from 'lucide-react'
import { useId, useState } from 'react'
import { Bot } from '../../components/Brand'
import { ClientChoice } from '../../components/ClientChoice'
import { Modal } from '../../components/Modal'
import { useI18n } from '../../i18n/I18nProvider'
import { IconDialog } from '../agents/IconDialog'
import type { Plan } from './model'

/**
 * What the project is called, how it looks, and with whom a session starts. All of it has an answer
 * already, so it is one line until somebody clicks it.
 */
export function Identity({
  plan,
  index,
  machine,
  client,
  change,
}: {
  plan: Plan
  index: number
  machine?: Machine
  client: Client
  change: (part: Partial<Plan>) => void
}) {
  const { t } = useI18n()
  const [open, show] = useState(false)
  return (
    <>
      <button
        className="obWhat"
        aria-haspopup="dialog"
        data-tip={t('setup.identity')}
        onClick={() => show(true)}
      >
        <Bot n={index} icon={plan.icon} />
        <b className="cut">{plan.name}</b>
        <Pencil />
      </button>
      {open && (
        <Modal title={t('setup.identity')} close={() => show(false)}>
          <Form {...{ plan, index, machine, client, change }} close={() => show(false)} />
        </Modal>
      )}
    </>
  )
}

function Form({
  plan,
  index,
  machine,
  client: usual,
  change,
  close,
}: Parameters<typeof Identity>[0] & { close: () => void }) {
  const { t } = useI18n()
  const form = useId()
  const [name, set] = useState(plan.name),
    [icon, setIcon] = useState(plan.icon),
    [client, choose] = useState(usual),
    [drawing, draw] = useState(false)
  const valid = slug.safeParse(name).success
  return (
    <>
      <form
        id={form}
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          change({ name, icon, client })
          close()
        }}
      >
        <div className="agentName">
          <button
            type="button"
            className="agentFace"
            aria-haspopup="dialog"
            aria-label={t('agents.editIcon')}
            data-tip={t('agents.editIcon')}
            onClick={() => draw(true)}
          >
            <Bot n={index} icon={icon} />
            <Pencil />
          </button>
          <label>
            {t('agents.name')}
            <input
              required
              autoFocus
              maxLength={48}
              value={name}
              aria-invalid={!valid}
              aria-describedby={valid ? undefined : form + 'name'}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {!valid && (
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
        <button className="btn primary" form={form} disabled={!valid}>
          {t('common.save')}
        </button>
      </div>
      {drawing && (
        <IconDialog
          index={index}
          name={name}
          initial={icon}
          close={() => draw(false)}
          save={(value) => {
            setIcon(value ?? undefined)
            return true
          }}
        />
      )}
    </>
  )
}
