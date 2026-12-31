import { maxFileBytes, maxFiles } from '@fledgent/contracts'
import { File as FileIcon, Paperclip, X } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { Notice } from '../../components/Notice'
import { useI18n } from '../../i18n/I18nProvider'
import { sizeOf } from '../storage/model'
import type { Attachments } from './useAttachments'

/** The files that go with the first task, and the button for those that are not pasted. */
export function AttachFiles({
  attached,
  done,
  children,
}: {
  attached: Attachments
  done: () => void
  children?: ReactNode
}) {
  const { t, fmt } = useI18n()
  const picker = useRef<HTMLInputElement>(null)
  const { files, problem, add, remove } = attached
  return (
    <div className="tmAttach">
      {files.length > 0 && (
        <ul aria-label={t('terminals.attached')}>
          {files.map((f) => (
            <li key={f.key}>
              {f.picture ? <img src={f.url} alt="" /> : <FileIcon />}
              <span>
                <b className="cut" title={f.name}>
                  {f.name}
                </b>
                <small>{sizeOf(fmt, f.bytes)}</small>
              </span>
              <button
                type="button"
                className="iconBtn small"
                aria-label={t('terminals.detach', { name: f.name })}
                data-tip={t('terminals.detach', { name: f.name })}
                onClick={() => {
                  remove(f.key)
                  done()
                }}
              >
                <X />
              </button>
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <Notice kind="warn">
          {problem.kind === 'full'
            ? t('terminals.attachFull', { count: maxFiles, size: fmt.bytes(maxFileBytes) })
            : t('terminals.attachUnreadable', { name: problem.name })}
        </Notice>
      )}
      <div className="flex">
        <button type="button" className="btn small" onClick={() => picker.current?.click()}>
          <Paperclip />
          {t('terminals.attach')}
        </button>
        {children}
        <small>{t('terminals.attachHint')}</small>
      </div>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void add([...(e.target.files ?? [])])
          // The same file can be chosen again after it was removed.
          e.target.value = ''
          done()
        }}
      />
    </div>
  )
}
