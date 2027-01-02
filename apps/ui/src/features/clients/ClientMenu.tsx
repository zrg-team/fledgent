import type { Client } from '@fledgent/contracts'
import { useState, type RefObject } from 'react'
import type { Ctx } from '../../app/context'
import { ClientLogo } from '../../components/ClientLogo'
import { Modal } from '../../components/Modal'
import { Popover } from '../../components/Popover'
import { useI18n } from '../../i18n/I18nProvider'
import { names } from '../../lib/clients'
import { isHere } from '../../lib/here'
import { useMachine } from '../../lib/useMachine'
import { addable } from '../overview/model'
import { GetClient, installers } from '../setup/GetClient'

type Props = { ctx: Ctx; close: () => void }

export function ClientMenu({ ctx, at, close }: Props & { at: RefObject<HTMLButtonElement | null> }) {
  const { t } = useI18n()
  const [install, choose] = useState<Client>()
  const { a } = ctx
  if (install) return <Install {...{ ctx, close }} client={install} />
  return (
    <Popover name="clientMenu" at={at} close={close} role="menu" label={t('overview.addClient')}>
      {addable(a).map((c) => (
        <button
          key={c}
          role="menuitem"
          disabled={ctx.working}
          onClick={() => {
            close()
            void ctx.send({ op: 'install', client: c })
          }}
        >
          <ClientLogo c={c} />
          <small>{t('overview.connect')}</small>
          {a.scan.totals[c] > 0 && <small>{t('common.sessions', { count: a.scan.totals[c] })}</small>}
        </button>
      ))}
      {installers()
        .filter((c) => !isHere(a, c))
        .map((c) => (
          <button key={c} role="menuitem" disabled={ctx.working} onClick={() => choose(c)}>
            <ClientLogo c={c} bare />
            {t('setup.getInstall', { client: names[c] })}
          </button>
        ))}
    </Popover>
  )
}

function Install({ ctx, close, client }: Props & { client: Client }) {
  const { t } = useI18n()
  const { machine, looking, look } = useMachine()
  function done() {
    close()
    // An existing profile may have been edited by hand. Installing a CLI must not replace it.
    if (ctx.a.profiles[client].state === 'absent') void ctx.send({ op: 'install', client })
    else ctx.refresh()
  }
  return (
    <Modal name="clientInstall" title={t('setup.getInstall', { client: names[client] })} close={close}>
      {machine ? (
        <GetClient
          only={client}
          windows={machine.platform === 'windows'}
          copy={ctx.copy}
          done={done}
          skip={close}
        />
      ) : looking ? (
        <p>{t('common.reading')}</p>
      ) : (
        <button className="btn" onClick={look}>
          {t('setup.getAgain')}
        </button>
      )}
    </Modal>
  )
}
