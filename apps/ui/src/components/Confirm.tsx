import { type Text, translateText } from '@fledgent/i18n'
import { LoaderCircle, type LucideIcon, Trash2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { Modal } from './Modal'
import { Notice } from './Notice'

/** Asks before something goes away: what goes, what stays, and the way back. */
export function Confirm({
  title,
  action,
  icon: Icon = Trash2,
  forGood = false,
  note,
  problem,
  disabled = false,
  extra,
  name,
  run,
  close,
  children,
}: {
  title: string
  /** The words on the button that does it. */
  action: string
  icon?: LucideIcon
  /** There is no way to get it back. */
  forGood?: boolean
  /** A word beside the buttons. */
  note?: ReactNode
  /** Why it did not work. */
  problem?: Text
  disabled?: boolean
  /** Another way out, before the button that does it. */
  extra?: ReactNode
  /** A class for what only this dialog has. */
  name?: string
  /** Says whether it worked. Then the dialog closes. */
  run: () => Promise<boolean>
  close: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const [busy, wait] = useState(false),
    [failed, fail] = useState(false)
  async function go() {
    wait(true)
    fail(false)
    if (await run()) return close()
    wait(false)
    fail(true)
  }
  return (
    <Modal title={title} busy={busy} name={name} close={close}>
      {failed && problem && <Notice kind="warn">{translateText(problem, t)}</Notice>}
      {children}
      <div className="formEnd">
        {note && <small>{note}</small>}
        <button className="btn ghost" disabled={busy} onClick={close}>
          {t('common.cancel')}
        </button>
        {extra}
        <button
          className={'btn ' + (forGood ? 'danger' : 'primary')}
          disabled={busy || disabled}
          onClick={() => void go()}
        >
          {busy ? <LoaderCircle className="turning" /> : <Icon />}
          {action}
        </button>
      </div>
    </Modal>
  )
}
