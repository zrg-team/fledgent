import { useI18n } from '../i18n/I18nProvider'

const step = 32

/**
 * The left edge of a panel, or the top one. Dragging it, or the arrow keys, make the panel larger or
 * smaller. How far that goes is up to the panel.
 */
export function Splitter({
  edge = 'left',
  resize,
}: {
  edge?: 'left' | 'top'
  /** With the new width, or the height at the top. */
  resize: (size: number) => void
}) {
  const { t } = useI18n()
  const top = edge === 'top',
    keys: Record<string, number> = top
      ? { ArrowUp: step, ArrowDown: -step }
      : { ArrowLeft: step, ArrowRight: -step }
  return (
    <div
      className="splitter"
      role="separator"
      data-edge={edge}
      aria-orientation={top ? 'horizontal' : 'vertical'}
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
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const { right, bottom } = e.currentTarget.parentElement!.getBoundingClientRect()
        resize(Math.round(top ? bottom - e.clientY : right - e.clientX))
      }}
      onKeyDown={(e) => {
        const by = keys[e.key]
        if (!by) return
        e.preventDefault()
        const { offsetWidth, offsetHeight } = e.currentTarget.parentElement!
        resize(Math.round((top ? offsetHeight : offsetWidth) + by))
      }}
    />
  )
}
