import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { fileOf, folderOf } from '../files'

/** The head of one file in a list: back to the list, the next one in it, and what was done to it. */
export function FileHead({
  title,
  back,
  path,
  order,
  go,
  how,
  amount,
  tool,
  children,
}: {
  /** The name of the list. */
  title: string
  back: () => void
  path: string
  order: string[]
  go: (path: string) => void
  how: string
  amount?: ReactNode
  tool?: ReactNode
  children?: ReactNode
}) {
  const { t } = useI18n()
  const at = order.indexOf(path)
  return (
    <>
      <div className="rnFileBar">
        <button className="rnBack" onClick={back}>
          <ArrowLeft />
          <span className="cut">{title}</span>
        </button>
        {tool}
        <button
          className="iconBtn small"
          data-tip={t('running.fileBefore')}
          aria-label={t('running.fileBefore')}
          disabled={at <= 0}
          onClick={() => go(order[at - 1]!)}
        >
          <ChevronUp />
        </button>
        <button
          className="iconBtn small"
          data-tip={t('running.fileAfter')}
          aria-label={t('running.fileAfter')}
          disabled={at === order.length - 1}
          onClick={() => go(order[at + 1]!)}
        >
          <ChevronDown />
        </button>
      </div>
      <div className="rnFileName">
        <div>
          <h2 className="cut" title={fileOf(path)}>
            {fileOf(path)}
          </h2>
          <small>
            <span className="cut" title={folderOf(path)}>
              {folderOf(path) || './'}
            </span>
            <span>· {how}</span>
            {amount && <span>· {amount}</span>}
          </small>
        </div>
        {children}
      </div>
    </>
  )
}
