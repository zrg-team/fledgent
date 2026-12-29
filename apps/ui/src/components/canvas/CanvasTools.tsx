import { LayoutGrid, Maximize, Minus, Plus } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import type { CanvasBoard } from './board'

const step = 1.22

/** What the buttons need from a map. */
type Board = Pick<CanvasBoard, 'follow' | 'state' | 'tidy' | 'zoomBy' | 'home' | 'fit'>

/** The buttons of a map. All of them are always there, so nothing beside them moves during a drag. */
export function CanvasTools({ board }: { board: Board }) {
  const { t } = useI18n()
  const { percent, moved } = useSyncExternalStore(board.follow, () => board.state)
  const button = (label: string, icon: ReactNode, act: () => void) => (
    <button className="iconBtn" data-tip={label} aria-label={label} onClick={act}>
      {icon}
    </button>
  )
  return (
    <div className="mapTools" role="group" aria-label={t('map.tools')}>
      <button
        className="iconBtn"
        data-tip={t(moved ? 'map.tidy' : 'map.moveHint')}
        aria-label={t('map.tidy')}
        disabled={!moved}
        onClick={() => board.tidy()}
      >
        <LayoutGrid />
      </button>
      {button(t('map.zoomOut'), <Minus />, () => board.zoomBy(1 / step, undefined, true))}
      <button className="mapPercent" data-tip={t('map.startView')} onClick={() => board.home()}>
        {percent}%
      </button>
      {button(t('map.zoomIn'), <Plus />, () => board.zoomBy(step, undefined, true))}
      {button(t('map.fit'), <Maximize />, () => board.fit())}
    </div>
  )
}
