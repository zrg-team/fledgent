import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { framed } from './useOpening'

/** The title bar, where the window has none. */
export function WindowBar() {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    if (!framed) return
    let closed = false
    const update = async () => {
      const full = await getCurrentWindow().isMaximized()
      if (!closed) setMaximized(full)
    }
    void update()
    window.addEventListener('resize', update)
    return () => {
      closed = true
      window.removeEventListener('resize', update)
    }
  }, [])
  if (!framed) return null

  const win = getCurrentWindow()
  return (
    <div className="windowBar" data-tauri-drag-region="">
      <button type="button" aria-label={t('app.windowMinimize')} onClick={() => void win.minimize()}>
        <Minus size={16} />
      </button>
      <button
        type="button"
        aria-label={t(maximized ? 'app.windowRestore' : 'app.windowMaximize')}
        onClick={() => void win.toggleMaximize()}
      >
        {maximized ? <Copy size={13} /> : <Square size={13} />}
      </button>
      <button
        type="button"
        className="windowClose"
        aria-label={t('common.close')}
        onClick={() => void win.close()}
      >
        <X size={16} />
      </button>
    </div>
  )
}
