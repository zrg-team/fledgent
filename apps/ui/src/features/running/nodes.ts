/** The node whose details are open. A session and a sub-agent have two pages: what it does, and what was said. */
export type Selection =
  | { pane: 'session'; id: string; talk?: boolean }
  | { pane: 'task'; session: string; id: string; talk?: boolean }
  | { pane: 'files'; session: string }
  | { pane: 'file'; session: string; path: string }
  | { pane: 'servers'; session: string }
  | { pane: 'folder' }
  | { pane: 'tree'; id: string }
  | { pane: 'outside' }
export type Open = (sel: Selection) => void
export const taskPort = (session: string, task: string) => session + '/' + task
export const filesPort = (session: string) => session + '/:files'
export const serversPort = (session: string) => session + '/:servers'
