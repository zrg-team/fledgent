import type { Route } from '@fledgent/contracts'
import { ShelfMark } from '../../components/shelf/ShelfMark'
import { serverIcon } from '../../lib/servers'
import { needsLook, type Standing } from './standing'

/** The icon of a server. Its color says whether it is on, or needs a look. */
export function ServerMark({ r, standing }: { r: Route; standing: Standing }) {
  return (
    <ShelfMark
      icon={serverIcon(r)}
      tone={needsLook(standing) ? 'warn' : r.enabled ? 'good' : undefined}
    />
  )
}
