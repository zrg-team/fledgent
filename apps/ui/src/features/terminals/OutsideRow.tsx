import type { ElsewhereSession } from '@fledgent/contracts'
import { translateText, type Text } from '@fledgent/i18n'
import { LoaderCircle, LogIn, SquareTerminal, X } from 'lucide-react'
import { memo, useMemo } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { outsideMood } from './list'
import { OutsideMark } from './Mark'
import { keyOf, programOf, titleOf } from './model'
import { ownerOutside } from './owner'
import type { Acts } from './useActs'
import { Works } from './Works'

export const wanted = (x: ElsewhereSession) => ({
  client: x.client,
  key: x.key,
  title: titleOf(x),
  dir: x.dir,
})

/** A session in another window. The button at the end brings it into the app. */
export const OutsideRow = memo(function OutsideRow({
  x,
  on,
  task,
  busy,
  problem,
  open,
  toggle,
  acts,
}: {
  x: ElsewhereSession
  /** It is on the page, or a part of its work is. */
  on: boolean
  task?: string
  /** It is on its way. */
  busy: boolean
  problem?: Text
  open: boolean
  toggle: (name: string) => void
  acts: Acts
}) {
  const { t } = useI18n()
  const name = keyOf(x),
    title = titleOf(x)
  const owner = useMemo(() => ownerOutside(acts, x), [acts, x])
  const label = t(
    x.copy ? 'terminals.open' : x.host === 'app' ? 'terminals.goOnHere' : 'terminals.moveHere',
  )
  return (
    <div className="tmEntry" data-on={on}>
      <div className="tmOut" data-copied={!!x.copy}>
        <button
          className="tmRow"
          data-mood={outsideMood(x)}
          aria-current={(on && !task) || undefined}
          onClick={() => acts.look({ kind: 'outside', name })}
        >
          <OutsideMark x={x} />
          <span>
            <b className="cut" title={title}>
              {title}
            </b>
            <OutsideState x={x} busy={busy} problem={problem} />
          </span>
        </button>
        {x.waits ? (
          <button
            className="iconBtn"
            data-tip={t('terminals.stay')}
            aria-label={t('terminals.stay')}
            onClick={() => acts.stay(x.client, x.key)}
          >
            <X />
          </button>
        ) : (
          <button
            className="iconBtn"
            data-tip={label}
            aria-label={label + ': ' + title}
            disabled={busy}
            onClick={() => acts.bring(wanted(x))}
          >
            {busy ? <LoaderCircle className="turning" /> : x.copy ? <SquareTerminal /> : <LogIn />}
          </button>
        )}
      </div>
      <Works owner={owner} at={task} open={open} toggle={() => toggle(name)} />
    </div>
  )
})

/** What happens with it, or else how it is doing and in which program. */
export function OutsideState({
  x,
  busy,
  problem = x.problem,
}: {
  x: ElsewhereSession
  busy: boolean
  problem?: Text
}) {
  const { t } = useI18n()
  const mood = outsideMood(x)
  const [tone, text] = busy
    ? ['working', t('terminals.moving')]
    : problem
      ? ['failed', translateText(problem, t)]
      : x.waits
        ? ['working', t('terminals.comesLater')]
        : x.copy
          ? ['open', t('terminals.goesOnHere')]
          : [mood, [t(`terminals.mood_${mood}`), programOf(x.app)].filter(Boolean).join(' · ')]
  return (
    <span className="tmDoing" data-mood={tone} title={problem ? text : undefined}>
      <span className="cut">{text}</span>
    </span>
  )
}
