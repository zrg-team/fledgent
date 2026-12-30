import { useEffect, useRef, type KeyboardEvent } from 'react'
import { useI18n } from '../../../i18n/I18nProvider'
import { street } from './street'
import type { CoverProps } from './types'
import { useScene, type Draw } from './useScene'

/** How flat the ground looks: 1 is straight from above. */
const tilt = 0.62
/** Radians in a millisecond. */
const speed = 0.00042
const { width, height, layers } = street
const reach = Math.hypot(width, height)

/** The sheet is unpacked once for all covers. A new cover can then draw at once. */
let sheet: HTMLImageElement | undefined
function whenReady(use: () => void) {
  sheet ??= Object.assign(new Image(), { src: street.image })
  if (sheet.complete) use()
  else sheet.addEventListener('load', use, { once: true })
}

/** A street made of 34 flat pictures. On the large cover the user can turn it. */
export function StackCover({ playing, large }: CoverProps) {
  const { t } = useI18n()
  const turned = useRef(0),
    held = useRef(false)
  /** Draws every slice a little higher than the one before, all turned by the same angle. */
  const draw: Draw = (ctx, w, h, time) => {
    if (!sheet?.complete) return
    const scale = Math.min((w * 0.94) / reach, (h * 0.94) / (reach * tilt + layers))
    // Keep the contact shadow attached to the footprint as the street turns.
    ctx.setTransform(scale, 0, 0, scale * tilt, w / 2, h / 2 + (layers / 2 + 2) * scale)
    ctx.rotate(time * speed + turned.current)
    ctx.save()
    ctx.fillStyle = '#09132370'
    ctx.shadowBlur = scale * 6
    ctx.shadowColor = '#071020'
    ctx.fillRect(-width / 2, -height / 2, width, height)
    ctx.restore()
    ctx.imageSmoothingEnabled = false
    // The gap between two layers is filled by drawing each one again, a screen pixel higher.
    const copies = Math.ceil(scale)
    for (let i = 0; i < layers; i++)
      for (let k = 0; k < copies; k++) {
        const up = (i + k / copies - layers / 2) * scale
        ctx.setTransform(scale, 0, 0, scale * tilt, w / 2, Math.round(h / 2 - up))
        ctx.rotate(time * speed + turned.current)
        ctx.drawImage(sheet, i * width, 0, width, height, -width / 2, -height / 2, width, height)
      }
  }
  const { canvas, show } = useScene(draw, playing, 0.72 / speed)
  useEffect(() => whenReady(show), [])
  function turn(by: number) {
    turned.current += by
    if (!playing) show()
  }
  if (!large) return <canvas ref={canvas} className="coverCanvas" />
  return (
    <canvas
      ref={canvas}
      className="coverCanvas turnable"
      role="img"
      tabIndex={0}
      aria-label={t('apps.turnLabel')}
      onPointerDown={(e) => {
        held.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (held.current) turn(e.movementX * 0.011)
      }}
      onPointerUp={() => {
        held.current = false
      }}
      onPointerCancel={() => {
        held.current = false
      }}
      onKeyDown={(e: KeyboardEvent) => {
        const by = { ArrowLeft: -0.12, ArrowRight: 0.12 }[e.key]
        if (by) turn(by)
      }}
    />
  )
}
