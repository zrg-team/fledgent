import { useI18n } from '../i18n/I18nProvider'

const step = 32

/**
 * The left edge of a panel. Dragging it, or the arrow keys, make the panel wider or narrower. How
 * far that goes is up to the styles of the panel.
 */
export function Splitter({ resize }: { resize: (width: number) => void }) {
  const { t } = useI18n()
  const right = (x: Element) => x.parentElement!.getBoundingClientRect().right
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={t('common.resize')}
      title={t('common.resize')}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button) return
        // It then hears of every move, also over a page that is shown in the panel.
        e.currentTarget.setPointerCapture(e.pointerId)
        e.preventDefault()
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          resize(Math.round(right(e.currentTarget) - e.clientX))
      }}
      onKeyDown={(e) => {
        const by = { ArrowLeft: step, ArrowRight: -step }[e.key]
        if (!by) return
        e.preventDefault()
        resize(Math.round(e.currentTarget.parentElement!.offsetWidth + by))
      }}
    />
  )
}
