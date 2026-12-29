import type { AgentTerminal } from '@fledgent/contracts'
import { memo, useMemo } from 'react'
import { useMoment } from '../../lib/useSecond'
import { Doing } from './Doing'
import { Mark } from './Mark'
import { moodOf, nameOf } from './model'
import { ownerHere } from './owner'
import { Tree } from './Tree'
import type { Acts } from './useActs'
import { Works } from './Works'

/** A session in the app. Its row says what the agent does without opening it. */
export const SessionRow = memo(function SessionRow({
  x,
  on,
  current,
  task,
  fresh,
  open,
  toggle,
  acts,
}: {
  x: AgentTerminal
  /** It is on the page, or a part of its work is. */
  on: boolean
  current: boolean
  task?: string
  /** It has finished while nobody was looking. */
  fresh: boolean
  open: boolean
  toggle: (name: string) => void
  acts: Acts
}) {
  const mood = useMoment(() => moodOf(x)),
    title = nameOf(x)
  const owner = useMemo(() => ownerHere(acts, x), [acts, x])
  return (
    <div className="tmEntry" data-on={on}>
      <button
        className="tmRow"
        data-mood={mood}
        aria-current={current || undefined}
        onClick={() => acts.choose(x.id)}
      >
        <Mark x={x} mood={mood} fresh={fresh} />
        <span>
          <b className="cut" title={title}>
            {title}
          </b>
          <Doing x={x} mood={mood} fresh={fresh} by={x.run && 'Fledgent'} />
          <Tree name={x.look?.tree} />
        </span>
      </button>
      <Works owner={owner} at={task} open={open} toggle={() => toggle(x.id)} />
    </div>
  )
})
