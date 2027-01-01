import { z } from 'zod'
import { Client } from './clients'
import type { Request } from './index'
import type { ProjectFile } from './files'
import { Resume, type PatchLine } from './terminal'

const id = z.string().min(1).max(100)
const port = z.number().int().min(1).max(65535)
const tree = z.string().max(300)
const commit = z.string().regex(/^[0-9a-f]{7,64}$/)
const container = z.string().regex(/^[0-9a-f]{12,64}$/)
/** A session of a client, by the ID that the client gave it. `runs` means that its client is open. */
const LiveOf = z.object({ client: Client, key: Resume, runs: z.boolean().optional() }).strict()
export type LiveOf = z.infer<typeof LiveOf>
/** So many sessions can be asked about at once. */
export const maxLive = 100
/** The chosen options of one question by their place, or an answer in other words. */
const LiveAnswer = z
  .object({
    picks: z.array(z.number().int().min(0).max(50)).max(50),
    text: z.string().trim().min(1).max(4000).optional(),
  })
  .strict()
export type LiveAnswer = z.infer<typeof LiveAnswer>
/** More about what runs in the folder of an agent, and how it is ended. */
export const LiveAsk = z.discriminatedUnion('op', [
  /** How much work there is in each session, which files it has changed, and what needs a look. */
  z.object({ op: z.literal('liveWork'), id, sessions: z.array(LiveOf).max(maxLive) }).strict(),
  /** What the first of the sessions has changed in a file. The others decide whose change it is. */
  z
    .object({
      op: z.literal('liveFile'),
      id,
      sessions: z.array(LiveOf).min(1).max(maxLive),
      path: z.string().min(1).max(1000),
    })
    .strict(),
  /** The figures of the last sessions of the project. They tell what is usual in it. */
  z.object({ op: z.literal('liveUsual'), id }).strict(),
  /** Ends the programs of a task of a session. */
  z
    .object({
      op: z.literal('liveEndTask'),
      id,
      session: z.string().min(1).max(200),
      task: z.string().min(1).max(500),
    })
    .strict(),
  /** Ends a program that no session has started. `since` tells it from a later one with this number. */
  z
    .object({
      op: z.literal('liveEndProgram'),
      id,
      pid: z.number().int().min(1),
      since: z.number().int(),
    })
    .strict(),
  /** Closes the client that shows a session in a terminal outside of the app. */
  z.object({ op: z.literal('liveEndSession'), id, client: Client, key: Resume }).strict(),
  /** Answers with an address that shows the website at a port in a frame of the app. */
  z.object({ op: z.literal('livePage'), id, port }).strict(),
  /** Opens something that answers on this computer in the browser. */
  z.object({ op: z.literal('liveShow'), id, port }).strict(),
  /**
   * The containers that belong to the project. `search` also looks in the logs of its sessions for the
   * ones that say nothing about where they belong. That takes longer, so it is a second question.
   */
  z.object({ op: z.literal('liveContainers'), id, search: z.boolean().optional() }).strict(),
  /** Stops or starts one of them. Nothing in it gets lost. */
  z.object({ op: z.literal('liveContainer'), id, container, how: z.enum(['start', 'stop']) }).strict(),
  /** What one of them has written after `from`, or the last of it. */
  z.object({ op: z.literal('liveContainerLog'), id, container, from: z.number().int().min(0) }).strict(),
  /**
   * The CI runs that belong to the project. This can ask GitHub, so only the Running page wants to know
   * it. Asking more often does not ask GitHub more often.
   */
  z.object({ op: z.literal('liveBuilds'), id }).strict(),
  /** The jobs of one of them. */
  z.object({ op: z.literal('liveBuild'), id, build: z.string().min(1).max(300) }).strict(),
  /**
   * What is changed, committed and on the remote, in the project and its worktrees. Sessions run in those
   * that are `busy`, so they are looked at more often. Nothing asks the remote.
   */
  z
    .object({
      op: z.literal('liveSource'),
      id,
      sessions: z
        .array(
          z
            .object({ client: Client, key: Resume, tree: z.string().min(1).max(300).optional() })
            .strict(),
        )
        .max(maxLive)
        .optional(),
    })
    .strict(),
  /** What one commit has changed. `tree` is empty for the folder of the project. */
  z.object({ op: z.literal('liveCommit'), id, tree, commit }).strict(),
  /** The changes in a file since the last commit, or those in one commit. It was at `from` before. */
  z
    .object({
      op: z.literal('liveDiff'),
      id,
      tree,
      path: z.string().min(1).max(1000),
      from: z.string().min(1).max(1000).optional(),
      commit: commit.optional(),
    })
    .strict(),
  /**
   * Answers what the session in a terminal of the app asks, with the keys of its client. `ask` is the
   * question that the user has seen, so that the answer never goes to a later one.
   */
  z
    .object({
      op: z.literal('liveAnswer'),
      id,
      terminal: z.string().regex(/^[a-f0-9]{16}$/),
      ask: z.string().min(1).max(300),
      answers: z.array(LiveAnswer).min(1).max(12),
    })
    .strict(),
])
export type LiveAsk = z.infer<typeof LiveAsk>

/** What runs in the folder of an agent at this moment. Read by engines/live and never stored. */
export type Live = {
  at: number
  branch: string | null
  sessions: LiveSession[]
  /** What Fledgent itself asks a client for this project. */
  runs: LiveRun[]
  /** Running in the folder, but not started by one of the sessions. */
  programs: LiveProgram[]
  /** What the programs of the project have called, and what is no part of it. */
  services: LiveService[]
  /** Linked worktrees of the repo. */
  trees: LiveTree[]
  /** The memory of the whole computer. */
  room: number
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
  /** What it wants to know from the user. It can go on with its work meanwhile. */
  asks?: LiveAsks
  doing: LiveStep | null
  /** Newest first. */
  steps: LiveStep[]
  /** Activity in periods of 20 seconds, oldest first. */
  beat: number[]
  load: LiveLoad
  /**
   * Every program that belongs to the session: the client itself, and all that it has started. Their sum
   * is what the session takes from the computer.
   */
  processes: LiveProcess[]
  /** It runs in a terminal of its own, so it can be closed from here. */
  closes: boolean
  tasks: LiveTask[]
  /** Sub-agents and background work that ended, newest first. */
  past: PastTask[]
  /** Only in a look at all folders, the absolute path where the session can resume. */
  dir?: string
  /** `agent` means that another session or Fledgent itself started it for a task. */
  host?: 'terminal' | 'app' | 'agent'
  /** The host program's lowercase executable name when known. An in-app terminal has its own ID. */
  app?: string | null
}
/** What a session wants to know. All texts are those of its agent and its client. */
export type LiveAsks = {
  id: string
  /** `approval` is a question of the client before it does something, and `plan` one about a plan. */
  kind: 'question' | 'approval' | 'plan'
  /** The session does not wait. The next message is the answer. */
  message?: boolean
  title: string | null
  about: string | null
  /** The command, the change or the plan. */
  text: string | null
  /** Empty when only its screen shows them, and the session is somewhere else. */
  questions: LiveChoice[]
}
export type LiveChoice = {
  header: string | null
  text: string
  /** Several of the options can be chosen. */
  many: boolean
  /** An answer in other words is possible too. */
  own: boolean
  options: { label: string; about: string | null }[]
}
/** Work that Fledgent gives to a client itself, such as comparing memories or testing a skill. */
export type LiveRun = {
  member?: string
  memberName?: string
  question?: string
  round?: string
  title?: string
  id: string
  /** What it is for. */
  op: Request['op'] | 'teamAsk'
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
  /** The first call can differ from the repeating rule. All times are in milliseconds. */
  schedule?: { cron: string | null; recurring: boolean; first: number | null; expires: number | null }
  /** When a one-time timer goes off. */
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
  /** Where it answers on this computer, when a browser can open it. */
  port: number | null
}
/** One program. `memory` is what it has for itself, so nothing is counted twice in a sum. */
export type LiveProcess = {
  pid: number
  /** Only when that one is in the same list. */
  parent: number | null
  name: string
  command: string
  /**
   * The task that it belongs to, or `now` for the command that the agent waits for. Null for the client
   * and what is a part of it.
   */
  task: string | null
  threads: number
  cpu: number
  memory: number
}
/** What the log of a session says about the work in it. `null` means that its client does not record it. */
export type LiveWork = {
  turns: number
  /** Blocks of thinking, and how many tokens went into them. */
  thinking: number | null
  thought: number | null
  /** How long it has really worked, without the time in which it waited or rested. */
  active: number
  fresh: number
  written: number
  read: number
  out: number
  /** The part of fresh, written and out that its sub-agents have used. */
  helped: number
  helpers: number | null
  failed: number | null
  /** By the list prices. Null when the price of one of its models is not known. */
  usd: number | null
}
/** `more` and `less` are lines. They are null when nobody knows them, as for a picture. */
export type LiveFile = {
  /** Below the folder of the project, or below the worktree. */
  path: string
  /** The worktree it is in. Null for the folder of the project. */
  tree: string | null
  how: 'new' | 'changed' | 'gone'
  more: number | null
  less: number | null
  at: number
  /** A program wrote it, like a lock file or a build. */
  made: boolean
  /** The log only names the file, so the lines are all that changed since the last commit. */
  sinceCommit: boolean
  /** The same small change was made in many files. Those have the same text here. */
  same: string | null
  /** The key of another session that has changed it as well. */
  also: string | null
}
export type LiveSign =
  /** The same command fails again and again. */
  | { kind: 'loop'; what: string; count: number }
  /** Another session changes the same file. It is named by its key. */
  | { kind: 'clash'; what: string; other: string }
/** What the log of one session says. */
export type LiveDone = {
  client: Client
  key: string
  work: LiveWork
  /** How many files it has changed itself. */
  changed: number
  files: LiveFile[]
  /** What needs a look, the most important first. */
  signs: LiveSign[]
}
/**
 * In the order of the question. Null for a session without a log, or whose log is not read to its end
 * yet. With `more` it helps to ask again soon.
 */
export type LiveWorks = { sessions: (LiveDone | null)[]; more: boolean }
/** The last sessions of a project, the newest first. */
export type LiveUsual = { sessions: Pick<LiveDone, 'client' | 'key' | 'work' | 'changed'>[] }
/** `patch` is null when the log only names the file, and Git does not know it either. */
export type LiveChange = { patch: PatchLine[] | null; sinceCommit: boolean; text: string }
export type LiveChanged = {
  /** Null when there is no inline text, including large or binary files. */
  file: LiveChange | null
  /** Only when the selected session's file is at this path in the project checkout. */
  project?: ProjectFile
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
export type LiveLoad = { cpu: number; memory: number; count: number; threads: number }
export type LiveProgram = {
  pid: number
  label: string
  /** A helper that a code editor started for itself. */
  editor: boolean
  /** Started by a session that has ended. */
  left: boolean
  since: number
  port: number | null
  load: LiveLoad
}
/** Something that the project uses, and that other projects can use as well. */
export type LiveService = {
  /** Its address. */
  id: string
  /** What it is, when its program or its port says so. */
  name: string | null
  /** The program that answers, when the system says which one. */
  program: string | null
  /** Null for this computer. */
  host: string | null
  port: number
  by: LiveServiceUser[]
}
/** Who uses it: a program of a session, or `program`, the number of one that no session has started. */
export type LiveServiceUser = {
  session: string | null
  /** The task in that session, or `now`. */
  task: string | null
  program: number | null
  /** The command. Empty for the client itself. */
  label: string
  /** When it was last connected, and whether it is at this moment. */
  at: number
  open: boolean
}
/** The containers of a project, by the programs on this computer that run them. */
export type LiveContainers = {
  at: number
  containers: LiveContainer[]
  /** Why nobody knows them: no such program runs, or this user may not ask it. */
  problem: 'off' | 'denied' | null
  /** A file of the project that says that it uses containers. */
  file: string | null
  /** There are containers that only the logs of sessions can tell about. Ask again with `search`. */
  unsure: number | null
}
export type LiveContainer = {
  id: string
  name: string
  image: string
  state: 'created' | 'running' | 'paused' | 'restarting' | 'removing' | 'exited' | 'dead'
  health: 'starting' | 'healthy' | 'unhealthy' | null
  /** When it was started, or when it ended. */
  since: number
  created: number
  /** The exit code of one that does not run. */
  code: number | null
  /** It has ended, but nobody has stopped it. */
  failed: boolean
  /** It is deleted when it ends, so nobody can start it again. */
  temporary: boolean
  /** The Compose project and its service. */
  stack: string | null
  service: string | null
  /** Where it answers on this computer, and its own port for that. A browser can open a `page`. */
  ports: { port: number; inside: number; page: boolean }[]
  /** `threads` are its processes and threads. Null while it does not run or nobody knows it yet. */
  load: LiveLoad | null
  /** The name that `docker` has for the program that runs it. */
  engine: string
  why: LiveWhy
}
/** How we know that it belongs to the project. A path is empty for the folder of the project itself. */
export type LiveWhy =
  | { kind: 'compose' | 'dev' | 'supabase' | 'mount'; path: string }
  | { kind: 'session'; client: Client; key: string; title: string | null; at: number }
/** The CI runs of a project, on the repositories of its Git remotes. */
export type LiveBuilds = {
  /** When GitHub has said this. Null while it was never asked. */
  at: number | null
  /** The project allows to ask. */
  on: boolean
  runs: LiveBuild[]
  /** Why nobody knows them. With `offline` and `busy` the runs are those of the last answer. */
  problem: LiveBuildProblem | null
  /** A file of the repository that says that it has CI. Null without a repository on GitHub. */
  file: string | null
}
export type LiveBuildProblem = 'missing' | 'signedOut' | 'denied' | 'busy' | 'offline'
/** `waiting` means that a person has to allow it on GitHub. */
export type LiveBuildState =
  | 'queued'
  | 'waiting'
  | 'running'
  | 'passed'
  | 'failed'
  | 'cancelled'
  | 'skipped'
export type LiveBuild = {
  id: string
  /** The workflow. */
  name: string
  /** The commit, or the title of the pull request. */
  title: string
  number: number
  attempt: number
  /** What has started it, in the words of GitHub. */
  event: string
  state: LiveBuildState
  since: number
  ended: number | null
  /** Or the tag. */
  branch: string | null
  commit: string
  /** With its owner. */
  repo: string
  url: string
  /**
   * How it belongs to the project. `here`: its branch is checked out, and the path is empty for the
   * folder of the project itself. `repo`: others work on it in the same repository.
   */
  why: { kind: 'here'; path: string } | { kind: 'branch' | 'tag' | 'repo' }
}
/** `step` is the one that failed, or that runs now. */
export type LiveJob = {
  id: number
  name: string
  state: LiveBuildState
  since: number | null
  ended: number | null
  step: string | null
  url: string | null
}
export type LiveJobs = { jobs: LiveJob[]; problem: LiveBuildProblem | null }
/** What source control says about the folders of a project. It is read on this computer. */
export type LiveSource = {
  at: number
  /** Its name. Null when there is none. */
  system: string | null
  /** Why nobody knows more: `missing` is a computer without Git, and `other` is not Git. */
  problem: LiveSourceProblem | 'missing' | 'other' | null
  /** The folder of the project, and then its worktrees. */
  places: LivePlace[]
  /** So many more worktrees were not looked at. */
  left: number
  /** When the remote was last asked. What others have done since then is not known here. */
  fetched: number | null
  stashed: number
}
export type LiveSourceProblem = 'denied' | 'slow' | 'failed'
/** One folder with a branch of its own. */
export type LivePlace = {
  /** The ID of the worktree. Empty for the folder of the project. */
  id: string
  path: string
  /** Null while no branch is checked out. */
  branch: string | null
  /** Null before the first commit. */
  head: string | null
  /** The branch on the remote that it follows. */
  upstream: string | null
  /** Commits that are only here, and those that are only on the remote. */
  ahead: number
  behind: number
  /** It was begun and is not finished. */
  doing: 'merge' | 'rebase' | 'cherryPick' | 'revert' | 'bisect' | null
  /** What differs from the last commit. Of very many, only the first are listed. */
  files: LiveSourceFile[]
  changed: number
  more: number
  less: number
  /** The latest first. */
  commits: LiveCommit[]
  /** On the remote, and not here yet. */
  incoming: LiveCommit[]
  /** Where the remote shows a commit. Its ID comes after the address. */
  web: { name: string; commit: string } | null
  problem: LiveSourceProblem | null
}
export type LiveSourceFile = {
  path: string
  /** Where it was before it was moved. */
  from: string | null
  how: 'new' | 'changed' | 'gone' | 'moved' | 'conflict'
  /** All of it or a part is chosen for the next commit. */
  staged: boolean
  more: number | null
  less: number | null
  /** When it was written last. Null for one that is gone. */
  at: number | null
  /** The session in the question whose command has written it at that time. */
  by: { client: Client; key: string } | null
}
export type LiveCommit = {
  id: string
  title: string
  author: string
  at: number
  /** It is on the remote. Null when there is none. */
  sent: boolean | null
}
/** Null when the commit is gone. */
export type LiveCommitted = {
  body: string
  files: LiveSourceFile[]
  left: number
} | null
/** `patch` is null for a picture and the like. With `cut` there is more than is shown. */
export type LiveDiff = { patch: PatchLine[] | null; cut: boolean } | null
/** The next question starts at `to`. */
export type LiveContainerLog = { from: number; to: number; text: string }
export type LiveTree = { id: string; path: string; branch: string | null }
