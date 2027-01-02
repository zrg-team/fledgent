import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useSyncExternalStore, type PointerEvent } from 'react'
import type { GraphBoard } from '../../../components/graph/board'
import { useI18n } from '../../../i18n/I18nProvider'
import { useCloseKey } from '../../../lib/useCloseKey'
import { Bars, useBarName } from './Bars'
import { calendar, storyOf, type Used } from './model'

/**
 * The history of the memories on the map: each dot grows with every time that it is opened, and what is
 * opened together lights up together. It stands in the place of the field for something new, and its
 * bars are days that somebody can go to.
 */
export function ReplayBar({ board, used, close }: { board: GraphBoard; used: Used; close: () => void }) {
  const { t } = useI18n()
  // What sessions open while it runs comes with the next time.
  const days = useMemo(() => calendar(used), []),
    story = useMemo(() => storyOf(used, days), []),
    nameOf = useBarName(days)
  useEffect(() => {
    board.play(story)
    return () => board.play()
  }, [board, story])
  useCloseKey(close)
  // A thousandth is as fine as anybody can see. What counts is the moment itself.
  useSyncExternalStore(board.follow, () => {
    const { replay } = board
    return replay ? Math.round(replay.part * 1000) * (replay.runs ? 1 : -1) : 0
  })
  const part = board.replay?.part ?? 0,
    runs = board.replay?.runs ?? true,
    over = part === 1,
    count = days.bars.length,
    bar = Math.min(count - 1, Math.floor(part * count)),
    seen = board.replay?.seen ?? 0,
    opened = useMemo(() => {
      let sum = 0
      return story.events.map((e) => (sum += e.read.length))
    }, [story])
  const go = (e: PointerEvent<HTMLElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    board.seek(Math.max(0, Math.min(1, (e.clientX - left) / width)))
  }
  const label = over ? t('memoryUse.again') : runs ? t('memoryUse.pause') : t('memoryUse.play'),
    Icon = over ? RotateCcw : runs ? Pause : Play,
    day = nameOf(days.bars[bar]!.from),
    sum = t('memoryUse.opened', { count: opened[seen - 1] ?? 0 })
  return (
    <div className="useReplay" role="group" aria-label={t('memoryUse.replay')}>
      <button
        className="iconBtn"
        autoFocus
        aria-label={label}
        data-tip={label}
        onClick={() => board.pause(!runs)}
      >
        <Icon />
      </button>
      <div>
        <div>
          <b>{day}</b>
          <small>{sum}</small>
        </div>
        <div
          className="useTime"
          role="slider"
          tabIndex={0}
          aria-label={t('memoryUse.moment')}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={bar}
          aria-valuetext={`${day} · ${sum}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            board.pause(false)
            go(e)
          }}
          onPointerMove={(e) => e.buttons && go(e)}
          onKeyDown={(e) => {
            const to = { ArrowLeft: bar - 1, ArrowRight: bar + 1, Home: 0, End: count }[e.key]
            if (to === undefined) return
            e.preventDefault()
            board.pause(false)
            board.seek(to >= count ? 1 : (Math.max(0, to) + 0.999) / count)
          }}
        >
          <Bars of={days} done={bar} />
        </div>
      </div>
      <button
        className="iconBtn"
        aria-label={t('common.close')}
        data-tip={t('common.close')}
        onClick={close}
      >
        <X />
      </button>
    </div>
  )
}
