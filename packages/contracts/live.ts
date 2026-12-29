import type { Client, Request } from './index'

/** What runs in the folder of an agent at this moment. Read by engines/live and never stored. */
export type Live = {
  at: number
  branch: string | null
  sessions: LiveSession[]
  /** What Fledgent itself asks a client for this project. */
  runs: LiveRun[]
  /** Running in the folder, but not started by one of the sessions. */
  programs: LiveProgram[]
  /** Linked worktrees of the repo. */
  trees: LiveTree[]
  /** Clients whose sessions could not be read. */
  unread: Client[]
}
export type LiveSession = {
  id: string
  client: Client
  /** The client's own ID, which its resume command takes. */
  key: string | null
  pid: number | null
  /** The terminal of the app that shows it. */
  terminal: string | null
  name: string | null
  title: string | null
  prompt: string | null
  /** `waiting` needs the user. `unknown` runs without a record of what it does. */
  state: 'waiting' | 'working' | 'idle' | 'unknown'
  /** When this state began. */
  since: number
  started: number
  model: string | null
  effort: string | null
  /** Tokens in the context, and how many fit when the client says so. */
  context: number
  window: number | null
  branch: string | null
  /** Below the folder or the worktree. */
  folder: string | null
  tree: string | null
  doing: LiveStep | null
  /** Newest first. */
  steps: LiveStep[]
  /** Activity in periods of 20 seconds, oldest first. */
  beat: number[]
  load: LiveLoad
  tasks: LiveTask[]
  /** Sub-agents and background work that ended, newest first. */
  past: PastTask[]
  /** Only in a look at all folders: where it has to go on, and what shows it. */
  dir?: string
  /** `agent` means that another session or Fledgent itself started it for a task. */
  host?: 'terminal' | 'app' | 'agent'
  app?: string | null
}
/** Work that Fledgent gives to a client itself, such as comparing memories or testing a skill. */
export type LiveRun = {
  id: string
  /** What it is for. */
  op: Request['op']
  /** The project. Without one it is about the whole computer. */
  agent: string | null
  client: Client
  /** Nobody asked for it just now. */
  auto: boolean
  since: number
  /** `lost` means that its program was closed before the run could end. */
  ended: { at: number; how: 'done' | 'failed' | 'stopped' | 'lost' } | null
  /** How many questions there will probably be. */
  of: number
  /** In the order in which they were asked. */
  asked: LiveQuestion[]
  load: LiveLoad
}
/** Without `ended` the client still works on it, or the run ended before there was an answer. */
export type LiveQuestion = {
  id: string
  /** What it is about, when there is a name for that. */
  about: string | null
  since: number
  ended: number | null
  /** The client gave no answer. */
  failed: boolean
  load: LiveLoad | null
}
export type LiveStep = {
  act:
    | 'read'
    | 'edit'
    | 'run'
    | 'search'
    | 'web'
    | 'agent'
    | 'skill'
    | 'plan'
    | 'ask'
    | 'mcp'
    | 'wait'
    | 'other'
  label: string
  at: number
  /** Absent while it runs. */
  took: number | null
  failed: boolean
}
export type LiveTask = {
  id: string
  /**
   * `program` still runs although the command that started it has ended. `question` is one that a run
   * of Fledgent itself has asked.
   */
  kind: 'agent' | 'question' | 'workflow' | 'command' | 'monitor' | 'timer' | 'server' | 'program'
  /** The sub-agent or workflow it belongs to. */
  parent: string | null
  title: string
  detail: string | null
  since: number
  /** When a timer goes off. */
  until: number | null
  model: string | null
  context: number
  tree: string | null
  doing: LiveStep | null
  steps: LiveStep[]
  beat: number[]
  phases: { title: string; state: 'done' | 'now' | 'next' }[]
  /** Finished and started agents of a workflow. */
  done: number
  of: number
  load: LiveLoad | null
  /** Where a command writes, and the last line it wrote. */
  output: string | null
  line: string | null
}
/** What it said or wrote can still be read. */
export type PastTask = Pick<
  LiveTask,
  'id' | 'kind' | 'parent' | 'title' | 'detail' | 'since' | 'output'
> & {
  ended: number
  failed: boolean
}
/** `cpu` is the share of the whole computer in percent, `memory` is in bytes. */
export type LiveLoad = { cpu: number; memory: number; count: number }
export type LiveProgram = {
  pid: number
  label: string
  /** A helper that a code editor started for itself. */
  editor: boolean
  /** Started by a session that has ended. */
  left: boolean
  since: number
  load: LiveLoad
}
export type LiveTree = { id: string; path: string; branch: string | null }
