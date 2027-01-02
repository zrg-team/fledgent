import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { projectHost } from '../../services/host'
import { localizeSample } from '../../demo/localize'
import { screens, type Device } from './model'

/** Space around a phone or tablet. A page for a desktop goes to the edges. */
const margin = 20

/** The frame with the result. A page keeps the width of the device and is made smaller to fit. */
export function Stage({
  shown,
  hold,
  title,
  device,
  open,
  picking,
  ref,
  children,
}: {
  hold?: boolean
  shown?: { url: string; page?: string }
  title: string
  device?: Device
  open?: boolean
  picking?: boolean
  ref: Ref<HTMLIFrameElement>
  /** What stands over the result. */
  children?: ReactNode
}) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const [room, measure] = useState<{ width: number; height: number }>()
  useEffect(() => {
    const seen = new ResizeObserver(([{ contentRect }]) => {
      const { width, height } = contentRect
      if (width && height) measure({ width, height })
    })
    seen.observe(box.current!)
    return () => seen.disconnect()
  }, [])
  let size: { width: number; height: number; scale: number } | undefined
  if (room && device) {
    const screen = screens[device]
    if ('height' in screen) {
      const { width, height, least } = screen
      const across = (room.width - margin * 2) / width,
        down = room.height - margin * 2
      const scale = Math.min(1, across, Math.max(least, down / height))
      size = { width, height: Math.min(height, down / scale), scale }
    } else {
      const scale = Math.min(1, room.width / screen.width)
      size = { width: room.width / scale, height: room.height / scale, scale }
    }
  } else if (room) size = { ...room, scale: 1 }
  return (
    <div className="pvStage" ref={box} data-device={device} data-picking={picking}>
      {size && shown && (
        <div
          className="pvScreen"
          style={{ width: size.width * size.scale, height: size.height * size.scale }}
        >
          <iframe
            ref={ref}
            name={hold ? 'fledgent-result' : undefined}
            title={title}
            src={shown.page === undefined ? shown.url : undefined}
            srcDoc={
              shown.page === undefined
                ? undefined
                : projectHost
                  ? shown.page
                  : localizeSample(shown.page, t)
            }
            referrerPolicy="no-referrer"
            allow="fullscreen; autoplay"
            sandbox={
              // Inline demo pages can contain edits. Keep them isolated from the app.
              shown.page !== undefined
                ? 'allow-scripts'
                : open
                  ? undefined
                  : 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads'
            }
            style={{ width: size.width, height: size.height, transform: `scale(${size.scale})` }}
          />
        </div>
      )}
      {children}
    </div>
  )
}
