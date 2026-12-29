import type { Result } from '@fledgent/contracts'
import { Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../../app/context'
import { localizeSample } from '../../demo/localize'
import { useI18n } from '../../i18n/I18nProvider'
import { preview } from '../../services/api'
import { canShow, icons, nameOf } from '../preview/model'
import { Stage } from '../preview/Stage'
import { Quick } from './parts'

type Still = { url: string | null; page?: string }

/** A small picture of a file. Undefined while it is asked for, and null when there is none. */
function useStill(agent: string, { path, at }: Result, wanted: boolean) {
  const [is, set] = useState<{ of: string; still: Still | null }>(),
    of = [agent, path, at].join('\n')
  useEffect(() => {
    if (!wanted) return
    let stopped = false
    const show = (still: Still | null) => stopped || set({ of, still })
    preview.still(agent, path).then(
      (still) => show(still.url || still.page ? still : null),
      () => show(null),
    )
    return () => {
      stopped = true
    }
  }, [of, wanted])
  return is?.of === of ? is.still : undefined
}
/** It cannot run anything. The address only counts as its own place, for its styles. */
function Frame({ still: { url, page }, title }: { still: Still; title: string }) {
  const { t } = useI18n()
  return (
    <iframe
      sandbox={page ? '' : 'allow-same-origin'}
      {...(page ? { srcDoc: localizeSample(page, t) } : { src: url! })}
      tabIndex={-1}
      aria-hidden="true"
      title={title}
    />
  )
}

/** The letters of a text are too small in here, so it is its icon, like all that has no picture. */
const drawn: Result['kind'][] = ['page', 'picture', 'pictures', 'video']
export function Thumb({ agent, x }: { agent: string; x: Result }) {
  const still = useStill(agent, x, drawn.includes(x.kind))
  const Icon = icons[x.kind]
  return <span className="whThumb">{still ? <Frame still={still} title={x.path} /> : <Icon />}</span>
}

/**
 * The same as large as its node is wide. A sound has its player, which is a page of Fledgent itself. A
 * video plays after a click on its picture, because many begin with black. What only shows something
 * while it runs starts after a click as well.
 */
export function Large({ ctx: { a, fail }, x }: { ctx: Ctx; x: Result }) {
  const { t } = useI18n()
  const sounds = x.kind === 'sound',
    film = x.kind === 'video',
    of = [a.id, x.path].join('\n')
  const still = useStill(a.id, x, !sounds && x.kind !== 'file')
  const [asked, ask] = useState(''),
    [live, show] = useState<{ of: string; url: string; page?: string }>()
  const frame = useRef<HTMLIFrameElement>(null)
  const runs = sounds || asked === of
  useEffect(() => {
    if (!runs) return
    let stopped = false
    preview.open(a.id, x.path).then(
      (next) => stopped || show({ of, ...next, url: next.url + (film ? '?play' : '') }),
      (e) => {
        if (stopped) return
        fail(e)
        ask('')
      },
    )
    return () => {
      stopped = true
    }
  }, [of, runs])
  const Icon = icons[x.kind],
    known = still === null || x.kind === 'file'
  return (
    <div className="whLarge" data-kind={x.kind}>
      {runs ? (
        <Stage
          key={of}
          ref={frame}
          shown={live?.of === of ? live : undefined}
          title={nameOf(x, t)}
          device={x.kind === 'page' ? 'desktop' : undefined}
          open={x.kind === 'pdf'}
        />
      ) : (
        <div className="whThumb">
          {still ? (
            <>
              <Frame still={still} title={x.path} />
              {film && (
                <button
                  type="button"
                  className="whPlay"
                  aria-label={t('overview.play') + ': ' + nameOf(x, t)}
                  onClick={() => ask(of)}
                >
                  <Play />
                </button>
              )}
            </>
          ) : (
            <div className="whBlank">
              <Icon />
              {known && <p>{t(canShow(x) ? 'overview.noPicture' : 'preview.otherProgram')}</p>}
              {known && canShow(x) && (
                <Quick icon={Play} name={t('overview.showHere')} act={() => ask(of)} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
