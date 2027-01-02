import { translateText } from '@fledgent/i18n'
import { ExternalLink, Pin, PinOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Notice } from '../../../components/Notice'
import { useI18n } from '../../../i18n/I18nProvider'
import { preview } from '../../../services/api'
import { Stage } from '../../preview/Stage'
import { clock, type WorkView } from '../model'
import { useFrame } from './useFrame'

const tenth = (seconds: number) => Math.round(seconds * 10) / 10

/** A video. A place in it is a moment, or everything between two of them. */
export function Film({ ctx, version, place, select, changed }: WorkView) {
  const { t } = useI18n()
  const [at, move] = useState(0)
  const [length, measure] = useState(0)
  const [broken, setBroken] = useState(false)
  const time = place?.kind === 'time' ? place : undefined
  /** The moment that this page has chosen itself. It is there already. */
  const own = useRef<number>(undefined)
  const { frame, shown, problem, unable, tell } = useFrame(
    ctx.a.id,
    version,
    ({ ready, broken, time: now }) => {
      if (broken) setBroken(true)
      if (ready) {
        setBroken(false)
        measure(ready.duration ?? 0)
        if (time) tell({ seek: time.from })
      }
      if (typeof now === 'number' && now >= 0) move(now)
    },
    changed,
  )
  useEffect(() => {
    if (time && time.from !== own.current) tell({ seek: time.from, play: false })
  }, [time?.from, tell])
  function start() {
    own.current = tenth(at)
    tell({ play: false })
    select?.({ kind: 'time', from: own.current })
  }
  function end() {
    tell({ play: false })
    if (time) select?.({ ...time, to: tenth(at) })
  }
  if (problem)
    return (
      <div className="pvEmpty">
        <Notice kind="warn">{translateText(problem, t)}</Notice>
      </div>
    )
  return (
    <>
      {/* It stays in the page while it says that it can not play, because a new try can work. */}
      <Stage ref={frame} hold shown={shown} title={version.file} />
      {broken || unable ? (
        <div className="workTime">
          <span role="alert">{t('work.broken_video')}</span>
          <button
            type="button"
            className="btn small"
            onClick={() => void preview.show(ctx.a.id, version.file, 'browser').catch(ctx.fail)}
          >
            <ExternalLink />
            {t('preview.browser')}
          </button>
        </div>
      ) : (
        select && (
          <div className="workTime">
            <output>
              {clock(at)}
              {length > 0 && ' / ' + clock(length)}
            </output>
            <button type="button" className="btn small" onClick={start}>
              <Pin />
              {t('work.startHere')}
            </button>
            <button
              type="button"
              className="btn small"
              disabled={!time || tenth(at) <= time.from}
              onClick={end}
            >
              {t('work.endHere')}
            </button>
            {time && (
              <button type="button" className="btn small ghost" onClick={() => select()}>
                <PinOff />
                {t('work.unselect')}
              </button>
            )}
          </div>
        )
      )}
    </>
  )
}
