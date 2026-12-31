import { Grade } from '../../components/Grade'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { serverIcon } from '../../lib/servers'
import type { Way } from '../../lib/ways'
import type { Supplied } from './rows'

export const tones: Partial<Record<Way, 'good' | 'warn'>> = { demand: 'good', bound: 'warn' }

/** The icon of a server, or the letter that the checks of a skill add up to. */
export const SupplyMark = ({ x }: { x: Supplied }) =>
  x.kind === 'server' ? (
    <ShelfMark icon={serverIcon(x.of)} tone={tones[x.way]} />
  ) : (
    <Grade grade={x.of.grade} score={x.of.score} />
  )
