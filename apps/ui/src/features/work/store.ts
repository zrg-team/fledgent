import type { WorkItem, WorkPlace } from '@fledgent/contracts'
import { useSyncExternalStore } from 'react'
import { newest, type Route } from './model'

/** What somebody looks at in one work. */
export type Look = {
  /** Without it, the newest version is shown, also when there is a newer one later. */
  file?: string
  /** The chosen place in each version. The same place in another one can be something else. */
  places?: Record<string, WorkPlace | undefined>
  /** The version beside it. */
  beside?: string
}
export type Draft = { text: string; files?: string[] }
/**
 * Where somebody was in the work of a project. It stays while the app is open, so that nothing is lost by
 * a look at another page, another version or another project.
 */
export type Desk = {
  item?: string
  looks: Record<string, Look>
  drafts: Record<string, Draft>
  routes: Record<string, Route>
  /** The chat stands beside the work. */
  chat: boolean
  /** What a narrow window shows of the two. */
  front: 'work' | 'chat'
}
const fresh: Desk = { looks: {}, drafts: {}, routes: {}, chat: true, front: 'work' }
const desks = new Map<string, Desk>()
const listeners = new Set<() => void>()
function listen(tell: () => void) {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

export const deskOf = (project: string) => desks.get(project) ?? fresh
export function setDesk(project: string, next: Partial<Desk>) {
  desks.set(project, { ...deskOf(project), ...next })
  for (const tell of listeners) tell()
}
export const useDesk = (project: string) => useSyncExternalStore(listen, () => deskOf(project))

/**
 * Changes what is looked at. While a place is chosen, something is written or two versions are compared, the
 * version stays, whatever arrives meanwhile. Else the newest one follows by itself.
 */
export function setLook(
  project: string,
  item: WorkItem,
  next: Look,
  draft = deskOf(project).drafts[item.key],
) {
  const { looks, drafts } = deskOf(project)
  const last = newest(item).file
  const file = next.file ?? last
  const held = !!next.places?.[file] || !!next.beside || !!draft?.text.trim() || !!draft?.files?.length
  setDesk(project, {
    looks: { ...looks, [item.key]: { ...next, file: held || file !== last ? file : undefined } },
    drafts: draft ? { ...drafts, [item.key]: draft } : drafts,
  })
}
export function setRoute(project: string, item: string, route: Route) {
  setDesk(project, { routes: { ...deskOf(project).routes, [item]: route } })
}
/** Opens a work, in one of its versions or in the newest. What was written about it stays. */
export function openWork(project: string, item: string, look?: Look) {
  const { looks } = deskOf(project)
  const next = look && { looks: { ...looks, [item]: { ...looks[item], beside: undefined, ...look } } }
  setDesk(project, { item, front: 'work', ...next })
}
