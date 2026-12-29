import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { native } from '../services/api'

/** Leave the OS caption in place until the Windows webview can take over. */
export function WindowBar() {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState<boolean>()
  useEffect(() => {
    if (!native || !navigator.userAgent.includes('Windows')) return
    const win = getCurrentWindow()
    let closed = false
    const update = async () => {
      const full = await win.isMaximized()
      if (!closed) setMaximized(full)
    }
    const ready = async () => {
      const full = await win.isMaximized()
      if (closed) return
      await win.setDecorations(false)
      if (!closed) setMaximized(full)
      if (!closed) window.addEventListener('resize', update)
    }
    void ready().catch(() => {
      /* Retain the native controls when the shell lacks permission. */
    })
    return () => {
      closed = true
      window.removeEventListener('resize', update)
    }
  }, [])
  if (maximized === undefined) return null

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
