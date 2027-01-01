import type { Live, LiveContainers, LiveService, LiveServiceUser } from '@fledgent/contracts'
import { titleOf, type Session } from './model'
import { runs } from './runs'
import type { Selection } from './nodes'

/** A container of the project has its own place on the map, also when a program of it is connected to it. */
export function servicesOf(live: Live, containers?: LiveContainers): LiveService[] {
  const own = new Set(containers?.containers.filter(runs).flatMap((c) => c.ports.map((p) => p.port)))
  return live.services.filter((s) => s.host || !own.has(s.port))
}
export const isOpen = (s: LiveService) => s.by.some((user) => user.open)
/** When somebody was connected to it last. */
export const lastOf = (s: LiveService) => Math.max(...s.by.map((user) => user.at))

/** Who uses a service: the name of its session, what it does there, and where both are shown. */
export function userOf(user: LiveServiceUser, sessions: Session[]) {
  if (!user.session)
    return { s: undefined, title: null, about: user.label, to: { pane: 'outside' } satisfies Selection }
  const s = sessions.find((x) => x.id === user.session)
  const task = s?.tasks.find((x) => x.id === user.task)
  const to: Selection = task
    ? { pane: 'task', session: user.session, id: task.id }
    : { pane: 'session', id: user.session }
  return { s, title: s ? titleOf(s) : null, about: task?.title || user.label, to }
}
