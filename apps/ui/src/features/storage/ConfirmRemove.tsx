import { Archive } from 'lucide-react'
import { Confirm } from '../../components/Confirm'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { type Picked, sizeOf } from './model'

const few = 5

/** Deleting cannot be undone, so the user sees once more what it is about. */
export function ConfirmRemove({
  picked,
  close,
  remove,
  pack,
}: {
  picked: Picked
  close: () => void
  remove: () => void
  /** Offered when it would also give most of the room back. */
  pack?: () => void
}) {
  const { t, fmt } = useI18n()
  const count = picked.ids.size,
    rows = [...(picked.rows?.values() ?? [])]
  return (
    <Confirm
      title={t('storage.removeTitle', { count })}
      action={t('storage.removeForever')}
      forGood
      name="wideDialog"
      close={close}
      // It goes on by itself, and the message about it comes at its end.
      run={async () => {
        remove()
        return true
      }}
      extra={
        pack && (
          <button className="btn" onClick={pack}>
            <Archive />
            {t('storage.packInstead')}
          </button>
        )
      }
    >
      {rows.length > 0 && (
        <ul className="rowList">
          {rows.slice(0, few).map((s) => (
            <li key={s.id} className="row">
              <span className="cut">{s.title ?? s.prompt ?? t('running.untitled')}</span>
              <small>{sizeOf(fmt, s.bytes)}</small>
            </li>
          ))}
          {rows.length > few && (
            <li className="row">
              <small>{t('running.more', { count: rows.length - few })}</small>
            </li>
          )}
        </ul>
      )}
      <Notice kind="warn">{t('storage.removeWarning', { size: sizeOf(fmt, picked.bytes) })}</Notice>
      <p>{t('storage.removeKeeps')}</p>
    </Confirm>
  )
}
