import type { LiveTask } from '@fledgent/contracts'
import { sign } from '../../lib/sign'

/** The phases of a workflow as a track that fills from left to right. */
export function Phases({ list }: { list: LiveTask['phases'] }) {
  if (!list.length) return null
  return (
    <span className="rnPhases" ref={sign}>
      {list.map((p, i) => (
        <span key={i} data-state={p.state} title={p.title}>
          <small className="cut">{p.title}</small>
        </span>
      ))}
    </span>
  )
}
