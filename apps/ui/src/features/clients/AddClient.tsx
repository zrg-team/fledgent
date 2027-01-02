import { Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { useI18n } from '../../i18n/I18nProvider'
import { isHere } from '../../lib/here'
import { part } from '../../lib/part'
import { addable } from '../overview/model'
import { installers } from '../setup/GetClient'

const ClientMenu = part(() => import('./ClientMenu').then((m) => m.ClientMenu))

/** Load the menu only after someone opens the list. */
export function AddClient({ ctx }: { ctx: Ctx }) {
  const { t } = useI18n()
  const at = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const all = !addable(ctx.a).length && installers().every((c) => isHere(ctx.a, c))
  const label = t(all ? 'overview.allClientsAdded' : 'overview.addClient')
  return (
    <>
      <button
        type="button"
        className="iconBtn small"
        ref={at}
        aria-label={label}
        data-tip={label}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={all || ctx.working || ctx.a.folderGone}
        onClick={() => show(!open)}
      >
        <Plus />
      </button>
      {open && <ClientMenu ctx={ctx} at={at} close={() => show(false)} />}
    </>
  )
}
