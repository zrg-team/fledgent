import { FolderOpen } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { canPick, folder } from '../services/api'

/** A folder of the computer. A click opens the window of the system, so nobody types a path. */
export function FolderPick({
  label,
  path,
  choose,
  failed,
}: {
  label: string
  path: string
  choose: (path: string) => void
  failed: () => void
}) {
  const { t } = useI18n()
  // A browser cannot open such a window, and does not say where a folder is.
  if (!canPick)
    return (
      <input
        autoFocus
        required
        aria-label={label}
        placeholder={t('agents.absolutePath')}
        value={path}
        onChange={(e) => choose(e.target.value)}
      />
    )
  return (
    <button
      type="button"
      className="btn folderPick"
      autoFocus={!path}
      aria-label={label + ': ' + (path || t('app.chooseFolder'))}
      onClick={() => folder().then((x) => x && choose(x), failed)}
    >
      <FolderOpen />
      <span className="cut">{path || t('app.chooseFolder')}</span>
      {path && <em>{t('overview.change')}</em>}
    </button>
  )
}
