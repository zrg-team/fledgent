import { translateText } from '@fledgent/i18n'
import { Crosshair } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Notice } from '../../../components/Notice'
import { useI18n } from '../../../i18n/I18nProvider'
import { Stage } from '../../preview/Stage'
import type { WorkView } from '../model'
import { useFrame } from './useFrame'

const part = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1

/** A picture. A place in it is a part of its width and height, so it stays where it is at every size. */
export function Picture({ ctx, version, place, select, changed }: WorkView) {
  const { t } = useI18n()
  const [picking, pick] = useState(false)
  const [broken, setBroken] = useState(false)
  const pin = place?.kind === 'point' ? { x: place.x, y: place.y } : null
  const { frame, shown, problem, unable, tell } = useFrame(
    ctx.a.id,
    version,
    ({ ready, broken, point, stop }) => {
      if (broken) setBroken(true)
      if (ready) {
        setBroken(false)
        tell({ pin, pick: picking })
      }
      if (select && point && part(point.x) && part(point.y)) select({ kind: 'point', ...point })
      if (stop) pick(false)
    },
    changed,
  )
  useEffect(() => tell({ pin, pick: picking, focus: picking }), [pin?.x, pin?.y, picking, tell])
  if (problem || unable || broken)
    return (
      <div className="pvEmpty">
        <Notice kind="warn">{problem ? translateText(problem, t) : t('work.broken_picture')}</Notice>
      </div>
    )
  return (
    <Stage ref={frame} hold shown={shown} title={version.file} picking={picking}>
      {select && (
        <button
          type="button"
          className="btn small workPoint"
          aria-pressed={picking}
          data-tip={t('work.pointHint')}
          onClick={() => pick(!picking)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !picking) return
            // It ends the pointing and does not leave the page.
            e.stopPropagation()
            pick(false)
          }}
        >
          <Crosshair />
          {t(picking ? 'work.pointing' : 'work.selectPoint')}
        </button>
      )}
    </Stage>
  )
}
