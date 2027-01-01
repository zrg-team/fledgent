import type { Hit } from '@fledgent/contracts'

/** The words and the row to show when opening a conversation from Running search. */
export type MessageMatch = { text: string; hit: Hit }

/** The node whose details are open. A session and a sub-agent have two pages: what it does, and what was said. */
export type Selection =
  | { pane: 'session'; id: string; talk?: boolean; match?: MessageMatch }
  | { pane: 'task'; session: string; id: string; talk?: boolean; match?: MessageMatch }
  | { pane: 'files'; session: string }
  | { pane: 'file'; session: string; path: string }
  | { pane: 'servers'; session: string }
  | { pane: 'folder' }
  | { pane: 'tree'; id: string }
  | { pane: 'outside' }
  | { pane: 'containers' }
  | { pane: 'container'; id: string }
  | { pane: 'builds' }
  | { pane: 'build'; id: string }
  | { pane: 'services' }
export type Open = (sel: Selection) => void
export const containersPort = 'containers'
export const buildsPort = 'builds'
export const servicesPort = 'services'
export const taskPort = (session: string, task: string) => session + '/' + task
export const filesPort = (session: string) => session + '/:files'
export const serversPort = (session: string) => session + '/:servers'
