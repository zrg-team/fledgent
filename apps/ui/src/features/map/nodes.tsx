import type { CSSProperties, ReactNode } from 'react'
import type { Port } from '../../components/canvas/useBoard'
import { purple } from '../../lib/palette'
import type { Point } from './graph'

export function xy([x, y]: Point, c = purple) {
  return { left: x, top: y, '--n': c } as CSSProperties
}

type Props = {
  /** The name of the node. */
  id: string
  /** Where its wires go. */
  to?: string
  port: Port
  p: Point
  c?: string
  title?: string
  act: () => void
}

export function Node({
  id,
  to,
  port,
  p,
  c = purple,
  text,
  detail,
  icon,
  act,
  minor = false,
  title,
}: Props & {
  text: string
  detail?: string
  icon: ReactNode
  minor?: boolean
}) {
  return (
    <button
      {...port(id, to)}
      data-move={id}
      className={'vnode ' + (minor ? 'minor' : '')}
      title={title || text}
      onClick={act}
      style={xy(p, c)}
    >
      <span className="gem" data-anchor>
        {icon}
      </span>
      <span className={'nodeLabel ' + (minor && text.length > 25 ? 'longNote' : '')}>
        {text}
        {detail && <em>{detail}</em>}
      </span>
    </button>
  )
}

export function ChipNode({ id, to, port, p, c, title, act, children }: Props & { children: ReactNode }) {
  return (
    <button
      {...port(id, to)}
      data-move={id}
      className="signal"
      style={xy(p, c)}
      title={title}
      onClick={act}
    >
      {children}
    </button>
  )
}
