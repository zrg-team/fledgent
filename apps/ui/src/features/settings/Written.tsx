import type { WrittenFiles } from '@fledgent/contracts'
import { FolderOpen, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { written } from '../../services/api'

type Props = { id: string; version: number; fail: (e: unknown) => void }

/** The files of a project beside the database, and which of them have another text. */
export function Written({ id, version, fail }: Props) {
  const { t } = useI18n()
  const [found, set] = useState<WrittenFiles>()
  const [busy, work] = useState(false)
  useEffect(() => {
    let stopped = false
    written(id).then(
      (next) => !stopped && set(next),
      // An older service does not know the question. Then there is nothing to show.
      () => {},
    )
    return () => void (stopped = true)
  }, [id, version])
  async function act(what: 'restore' | 'folder') {
    work(true)
    try {
      set(await written(id, what))
    } catch (e) {
      fail(e)
    }
    work(false)
  }
  if (!found) return null
  const { folder, differences } = found
  // Two good texts are no broken file, and only somebody can say which one stays.
  const broken = differences.some(({ why }) => why !== 'both')
  return (
    <section className="card pad written" aria-busy={busy}>
      <div className="between">
        <h2>{t('settings.files')}</h2>
        <button type="button" className="btn small" title={folder} onClick={() => void act('folder')}>
          <FolderOpen />
          {t('settings.filesOpen')}
        </button>
      </div>
      <p>{t('settings.filesHint')}</p>
      {differences.length ? (
        <>
          <ul>
            {differences.map(({ file, line, why }) => {
              const name = file || t('settings.filesFolder')
              return (
                <li key={file}>
                  <b>{line ? t('settings.fileLine', { file: name, line }) : name}</b>
                  <small>{t(`settings.file_${why}`)}</small>
                </li>
              )
            })}
          </ul>
          {broken && (
            <div className="between">
              <small>{t('settings.filesDiffer')}</small>
              <button
                type="button"
                className="btn small"
                data-tip={t('settings.filesRestoreHint')}
                disabled={busy}
                onClick={() => void act('restore')}
              >
                <RotateCcw />
                {t('settings.filesRestore')}
              </button>
            </div>
          )}
        </>
      ) : (
        <small>{t('settings.filesSame')}</small>
      )}
    </section>
  )
}
