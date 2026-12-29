import { modelSides, type ModelFacts, type ModelLook } from '@fledgent/contracts'
import { Grid3x3, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

/** How large a 3D file is, and the ways to look at it. */
export function ModelBar({ facts, look }: { facts: ModelFacts; look: (look: ModelLook) => void }) {
  const { t, fmt } = useI18n()
  const { size, unit, triangles, parts, clips } = facts
  const [lines, setLines] = useState(false),
    [picked, setClip] = useState(0),
    [plays, setPlays] = useState(
      clips.length > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches,
    )
  const clip = clips[picked] ? picked : 0
  // Also after a new version of the file, which begins without them.
  useEffect(() => {
    look({ lines, clip: plays ? clip : null })
  }, [facts, lines, clip, plays])
  // Things in metres are often as small as a cup.
  const small = unit === 'm' && Math.max(...size) < 1
  const sizes = size.map((x) => fmt.number(Number((small ? x * 100 : x).toPrecision(3)))).join(' × ')
  const label = t('preview.lines')
  return (
    <div className="pvModel" data-scheme="dark">
      <span>
        <b>
          {sizes} {small ? 'cm' : unit}
        </b>
        {t('preview.triangles', { count: triangles })}
        {parts > 1 && ' · ' + t('preview.parts', { count: parts })}
      </span>
      {clips.length > 0 && (
        <span className="pvClips">
          <button
            aria-label={t(plays ? 'preview.pause' : 'preview.play')}
            data-tip={t(plays ? 'preview.pause' : 'preview.play')}
            onClick={() => setPlays(!plays)}
          >
            {plays ? <Pause /> : <Play />}
          </button>
          {clips.length > 1 ? (
            <select
              aria-label={t('preview.clip')}
              value={clip}
              onChange={(e) => (setClip(Number(e.target.value)), setPlays(true))}
            >
              {clips.map((name, i) => (
                <option key={i} value={i}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <span className="cut">{clips[0]}</span>
          )}
        </span>
      )}
      <span className="pvSides" role="group" aria-label={t('preview.sides')}>
        {modelSides.map((from) => (
          <button key={from} onClick={() => look({ from })}>
            {t(`preview.side_${from}`)}
          </button>
        ))}
        <button
          aria-pressed={lines}
          aria-label={label}
          data-tip={label}
          onClick={() => setLines(!lines)}
        >
          <Grid3x3 />
        </button>
      </span>
    </div>
  )
}
