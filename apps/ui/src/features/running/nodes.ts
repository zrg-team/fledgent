/** The node whose details are open. */
export type Selection =
  | { pane: 'session'; id: string }
  | { pane: 'task'; session: string; id: string }
  | { pane: 'folder' }
  | { pane: 'tree'; id: string }
  | { pane: 'outside' }
export type Open = (sel: Selection) => void
export const taskPort = (session: string, task: string) => session + '/' + task
