import type { SessionQuery, StoredSession } from '@fledgent/contracts'
import { storage } from '../../services/api'

/** Every session on the disk that fits, newest first. It stops early once nobody waits for it. */
export async function allStored(
  about: Pick<SessionQuery, 'agent'>,
  gone: () => boolean,
): Promise<StoredSession[]> {
  const all: StoredSession[] = []
  while (!gone()) {
    const { list, total } = await storage.sessions({
      ...{ ...about, own: true, sort: 'new' },
      ...{ from: all.length, count: 500 },
    })
    all.push(...list)
    if (!list.length || all.length >= total) break
  }
  return all
}
