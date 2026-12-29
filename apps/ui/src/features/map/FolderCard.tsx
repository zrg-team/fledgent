import { FolderOpen } from 'lucide-react'
import { Fragment } from 'react'
import type { Ctx } from '../../app/context'
import type { Port } from '../../components/canvas/useBoard'
import { useI18n } from '../../i18n/I18nProvider'
import { preview } from '../../services/api'

/** The folder that the agent works in. It opens in the file manager of the computer. */
export function FolderCard({
  ctx: { a, fail },
  full,
  port,
}: {
  ctx: Ctx
  /** Shows the whole path. */
  full: boolean
  port: Port
}) {
  const { t } = useI18n()
  const parts = a.root.match(/[^\\/]*[\\/]*/g) ?? []
  return (
    <button
      className="node nodeRow"
      {...port('workspace', 'agent')}
      data-move="workspace"
      title={t('map.openFolder') + '\n' + a.root}
      onClick={() => void preview.show(a.id, '', 'folder').catch(fail)}
    >
      <FolderOpen />
      <span>
        <b className="cut">{t('map.folder')}</b>
        {full ? (
          <small>
            {/* A long path goes on in the next line after a folder, not in the middle of its name. */}
            {parts.map((part, i) => (
              <Fragment key={i}>
                {part}
                <wbr />
              </Fragment>
            ))}
          </small>
        ) : (
          <small className="cut">{parts.filter(Boolean).slice(-2).join('')}</small>
        )}
      </span>
    </button>
  )
}
