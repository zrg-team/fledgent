import type {
  AgentTerminal,
  Client,
  ElsewhereSession,
  StoredSession,
  TerminalLook,
  TerminalPast,
  TerminalTask,
} from '@fledgent/contracts'
import { names } from '../../lib/clients'
import { lastPart } from '../../lib/paths'

export type Mood = 'starting' | 'waiting' | 'working' | 'idle' | 'open' | 'ended' | 'stopped' | 'failed'

/** A client needs a moment before anything is known about its session. */
const settling = 20000

/** How the agent in a terminal is doing. `open` means that its client does not say. */
export function moodOf(x: AgentTerminal): Mood {
  if (x.ended) {
    if (x.ended.stopped) return 'stopped'
    return x.ended.code && !x.ended.lost ? 'failed' : 'ended'
  }
  if (x.look && x.look.state !== 'unknown') return x.look.state
  return Date.now() - x.since < settling ? 'starting' : 'open'
}
/**
 * Whether an ended session shows its conversation in place of its terminal. What a client leaves in
 * that is often only the command to go on with, and what it showed is lost when the app closes. After
 * an error the terminal stays, because the reason is there. `empty` says that nothing is in it.
 */
export function leavesTalk(x: AgentTerminal, empty: boolean) {
  if (!x.ended) return false
  return empty || !!x.ended.lost || (!!x.resume && moodOf(x) !== 'failed')
}
/** What a session is about, in the words of its client or else of the user. */
export const nameOf = (x: AgentTerminal) =>
  x.look?.title ?? x.title ?? x.look?.prompt ?? x.task ?? names[x.client]
/** What the user hears about a session on another page. */
export const eventText = {
  waiting: 'terminals.noticeWaiting',
  done: 'terminals.noticeDone',
  failed: 'terminals.noticeFailed',
} as const

/** The sessions of each agent. The list is in this order already. */
export function groups(list: AgentTerminal[]) {
  const by = new Map<string, AgentTerminal[]>()
  for (const x of list) by.set(x.agent, [...(by.get(x.agent) ?? []), x])
  return [...by].map(([agent, sessions]) => ({ agent, sessions }))
}
export const countOf = (list: AgentTerminal[], mood: Mood) =>
  list.filter((x) => moodOf(x) === mood).length

/** The next session in the list, or the one before. After the last one comes the first. */
export function beside(list: AgentTerminal[], id: string | undefined, step: 1 | -1) {
  const at = list.findIndex((x) => x.id === id)
  return list[(at + step + list.length) % list.length]?.id
}

/** A session with what is known about it, whether it runs in the app or in another window. */
type Looked = { look?: TerminalLook }
/** The same for the parts of its work, which show it and lead back to it. */
export type Owner = Looked & {
  client: Client
  /** The ID that its client gave it. Without one nothing it says can be read. */
  key?: string
  agent?: string
  name: string
  /** Shows a part of its work, or else the session itself. */
  show: (task?: string) => void
}

/** A sub-agent or background work of a session, while it runs or after that. */
export type Work = TerminalTask | TerminalPast
type Kind = TerminalTask['kind']
export const endOf = (w: Work) => ('ended' in w ? w.ended : undefined)
export const findWork = (x: Looked, id: string): Work | undefined =>
  x.look?.tasks.find((t) => t.id === id) ?? x.look?.past.find((t) => t.id === id)

/** What the session runs, each part below the one that started it. */
export function worksOf(x: Looked): (TerminalTask & { depth: number })[] {
  const all = x.look?.tasks.filter((t) => t.kind !== 'server') ?? []
  const below = (parent: string | null, depth: number): (TerminalTask & { depth: number })[] =>
    all
      .filter((t) => (all.some((p) => p.id === t.parent) ? t.parent : null) === parent)
      .flatMap((t) => [{ ...t, depth }, ...(depth < 3 ? below(t.id, depth + 1) : [])])
  return below(null, 0)
}
/** MCP servers run as long as the session, so they are not news. */
export const serversOf = (x: Looked) => x.look?.tasks.filter((t) => t.kind === 'server') ?? []

/** The three things the page can show side by side. */
export const sorts = ['session', 'agent', 'command'] as const
export type Sort = (typeof sorts)[number]
export const sortOf = (kind: Kind): Sort | undefined =>
  kind === 'agent' || kind === 'workflow'
    ? 'agent'
    : kind === 'command' || kind === 'monitor'
      ? 'command'
      : undefined

/** What the page shows instead of a terminal. */
export type Spot =
  | { kind: 'task'; terminal: string; id: string }
  /** A session of another window, or a part of its work. */
  | { kind: 'outside'; name: string; task?: string }
  /** An earlier session. `agent` is the project on whose page it was chosen. */
  | { kind: 'stored'; agent?: string; session: StoredSession }

/** A session that can come into the app. */
export type Wanted = { client: Client; key: string; title: string; dir?: string | null }
export const keyOf = (x: { client: Client; key: string }) => x.client + ':' + x.key
export const titleOf = (x: ElsewhereSession) =>
  x.title ?? x.name ?? x.prompt ?? names[x.client] + ' · ' + lastPart(x.dir)

/** The programs that people run agents in, by the name of their file. */
const programs: Record<string, string> = {
  'fledgent-term': 'Fledgent',
  windowsterminal: 'Windows Terminal',
  code: 'VS Code',
  'code - insiders': 'VS Code Insiders',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  zed: 'Zed',
  devenv: 'Visual Studio',
  'wezterm-gui': 'WezTerm',
  alacritty: 'Alacritty',
  mintty: 'Git Bash',
  iterm2: 'iTerm',
  terminal: 'Terminal',
  'gnome-terminal-server': 'GNOME Terminal',
  konsole: 'Konsole',
  tmux: 'tmux',
}
export const programOf = (app: string | null) =>
  app && (Object.hasOwn(programs, app) ? programs[app] : app[0].toUpperCase() + app.slice(1))
