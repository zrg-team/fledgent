import type { LiveSourceFile } from '@fledgent/contracts'
import { useState } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { Count } from '../Count'
import { fileOf, folderOf } from '../files'

const few = 40

/** Files that differ from the last commit, or that a commit has changed. */
export function SourceFiles({
  files,
  left = 0,
  act,
}: {
  files: LiveSourceFile[]
  /** So many more are not known here. */
  left?: number
  act: (file: LiveSourceFile) => void
}) {
  const { t } = useI18n()
  const [all, show] = useState(false)
  const rows = all ? files : files.slice(0, few)
  const more = files.length - rows.length
  return (
    <>
      {rows.map((f) => (
        <li key={f.path}>
          <button className="rnFile" data-how={f.how} onClick={() => act(f)}>
            <i title={t(`source.how_${f.how}`)}>
              {f.how === 'conflict' ? '!' : t(`source.how_${f.how}`).charAt(0)}
            </i>
            <span className="cut" title={f.from ? f.from + ' → ' + f.path : f.path}>
              {fileOf(f.path)}
              <small>{folderOf(f.path)}</small>
            </span>
            {f.staged && <small>{t('source.staged')}</small>}
            {f.how === 'conflict' && <small data-asks>{t('source.how_conflict')}</small>}
            <Count {...f} />
          </button>
        </li>
      ))}
      {more > 0 && (
        <li>
          <button onClick={() => show(true)}>{t('running.more', { count: more + left })}</button>
        </li>
      )}
      {!more && left > 0 && <li className="row">{t('running.more', { count: left })}</li>}
    </>
  )
}
